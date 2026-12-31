/**
 * Editor interativo de fotos (redimensionar/zoom + reposicionar/arrastar + proporção):
 * - Renderiza o palco em <canvas> usando a MESMA função computeCropRect() da exportação
 *   (elimina qualquer deslocamento vertical/horizontal no Android WebView).
 * - Prévia contextual ao vivo para 'avatar' (quadrada arredondada + redonda) e 'cover' (cartão de capa).
 * - Modo em lote estilo Instagram (openMultiImageCropper) com faixa de miniaturas e recorte por foto.
 */
import { esc } from '../utils.js';
import { icon } from '../icons.js';

export const CROP_ASPECTS = [
  { id: '1:1', label: '1:1', ratio: 1 },
  { id: '3:4', label: '3:4', ratio: 3 / 4 },
  { id: '4:3', label: '4:3', ratio: 4 / 3 },
  { id: '16:9', label: '16:9', ratio: 16 / 9 },
  { id: '9:16', label: '9:16', ratio: 9 / 16 },
  { id: 'free', label: 'Original', ratio: 0 }
];

/** Calcula o tamanho desenhado da imagem (modo cover * zoom) e os limites máximos de deslocamento. */
export function computeCoverMetrics(imgW, imgH, boxW, boxH, zoom = 1) {
  const safeImgW = Math.max(1, Number(imgW) || 1);
  const safeImgH = Math.max(1, Number(imgH) || 1);
  const safeBoxW = Math.max(1, Number(boxW) || 1);
  const safeBoxH = Math.max(1, Number(boxH) || 1);
  const safeZoom = Math.max(1, Math.min(4, Number(zoom) || 1));

  const baseScale = Math.max(safeBoxW / safeImgW, safeBoxH / safeImgH);
  const scale = baseScale * safeZoom;
  const drawW = safeImgW * scale;
  const drawH = safeImgH * scale;
  const maxTx = Math.max(0, (drawW - safeBoxW) / 2);
  const maxTy = Math.max(0, (drawH - safeBoxH) / 2);
  return { scale, drawW, drawH, maxTx, maxTy };
}

/** Mantém o deslocamento (tx, ty) dentro dos limites para nunca expor faixas vazias no recorte. */
export function clampPan(tx, ty, maxTx, maxTy) {
  const cx = Math.max(-maxTx, Math.min(maxTx, Number(tx) || 0));
  const cy = Math.max(-maxTy, Math.min(maxTy, Number(ty) || 0));
  return { tx: cx || 0, ty: cy || 0 };
}

/** Converte zoom e pan do enquadramento para o retângulo exato (sx, sy, sw, sh) na imagem original. */
export function computeCropRect(imgW, imgH, boxW, boxH, zoom = 1, tx = 0, ty = 0) {
  const { scale, drawW, drawH, maxTx, maxTy } = computeCoverMetrics(imgW, imgH, boxW, boxH, zoom);
  const clamped = clampPan(tx, ty, maxTx, maxTy);

  const imgLeft = (boxW - drawW) / 2 + clamped.tx;
  const imgTop = (boxH - drawH) / 2 + clamped.ty;

  const sx = Math.max(0, Math.min(imgW - 1, -imgLeft / scale));
  const sy = Math.max(0, Math.min(imgH - 1, -imgTop / scale));
  const sw = Math.max(1, Math.min(imgW - sx, boxW / scale));
  const sh = Math.max(1, Math.min(imgH - sy, boxH / scale));
  return { sx, sy, sw, sh };
}

/** Cria o estado inicial de edição para uma fila de fotos (helper puro testável). */
export function createBatchCropState(count, defaultAspect = 'free') {
  const aspect = CROP_ASPECTS.some((a) => a.id === defaultAspect) ? defaultAspect : 'free';
  return Array.from({ length: Math.max(0, Number(count) || 0) }, () => ({
    aspect,
    zoom: 1,
    tx: 0,
    ty: 0,
    useFull: false
  }));
}

function loadFileToImage(file) {
  return new Promise((resolve, reject) => {
    const readWithReader = () => {
      const reader = new FileReader();
      reader.onerror = () => reject(new Error('Não foi possível ler a imagem.'));
      reader.onload = () => {
        const img = new Image();
        img.onload = () => resolve({ img, src: img.src, cleanup: () => {} });
        img.onerror = () => reject(new Error('Formato de imagem não suportado.'));
        img.src = String(reader.result || '');
      };
      reader.readAsDataURL(file);
    };

    if (typeof URL !== 'undefined' && typeof URL.createObjectURL === 'function') {
      let objUrl = '';
      try {
        objUrl = URL.createObjectURL(file);
        const img = new Image();
        img.onload = () => resolve({ img, src: objUrl, cleanup: () => URL.revokeObjectURL(objUrl) });
        img.onerror = () => {
          URL.revokeObjectURL(objUrl);
          readWithReader();
        };
        img.src = objUrl;
        return;
      } catch (err) {
        if (objUrl) URL.revokeObjectURL(objUrl);
      }
    }
    readWithReader();
  });
}

function renderCroppedDataUrl(img, rect, maxSize, quality) {
  let outW = Math.round(rect.sw);
  let outH = Math.round(rect.sh);
  if (outW > maxSize || outH > maxSize) {
    const s = Math.min(maxSize / outW, maxSize / outH);
    outW = Math.max(1, Math.round(outW * s));
    outH = Math.max(1, Math.round(outH * s));
  }
  const canvas = document.createElement('canvas');
  canvas.width = outW;
  canvas.height = outH;
  const ctx = canvas.getContext('2d');
  if (!ctx) return '';
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(img, rect.sx, rect.sy, rect.sw, rect.sh, 0, 0, outW, outH);
  return canvas.toDataURL('image/jpeg', quality);
}

function drawCanvasCover(canvas, img, rect) {
  if (!canvas) return;
  const ctx = canvas.getContext('2d');
  if (!ctx) return;
  ctx.clearRect(0, 0, canvas.width, canvas.height);
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(img, rect.sx, rect.sy, rect.sw, rect.sh, 0, 0, canvas.width, canvas.height);
}

function previewBlockHtml(previewMode) {
  if (previewMode === 'cover') {
    return `
      <div class="icr-live-preview is-cover" aria-label="Prévia da capa">
        <canvas id="icr-prev-cover" width="320" height="120"></canvas>
        <span class="icr-prev-veil" aria-hidden="true"></span>
        <div class="icr-prev-overlay" aria-hidden="true">
          <span class="icr-prev-av"></span>
          <span class="icr-prev-lines"><i></i><b></b></span>
        </div>
        <span class="icr-prev-tag">Prévia da capa</span>
      </div>`;
  }
  if (previewMode === 'avatar') {
    return `
      <div class="icr-live-preview is-avatar" aria-label="Prévia da foto de perfil">
        <div class="icr-prev-av-item">
          <canvas class="icr-prev-sq" id="icr-prev-sq" width="96" height="96"></canvas>
          <span class="tiny muted">Perfil</span>
        </div>
        <div class="icr-prev-av-item">
          <canvas class="icr-prev-rd" id="icr-prev-rd" width="96" height="96"></canvas>
          <span class="tiny muted">Menu</span>
        </div>
      </div>`;
  }
  return '';
}

function openCropperSession(loadedItems, {
  maxSize = 1280,
  quality = 0.82,
  aspect = 'free',
  round = false,
  previewMode = '',
  title = 'Ajustar foto'
} = {}) {
  const isBatch = loadedItems.length > 1;
  const states = createBatchCropState(loadedItems.length, aspect);
  let activeIdx = 0;

  return new Promise((resolve, reject) => {
    const existing = document.getElementById('img-crop-overlay');
    if (existing) existing.remove();

    const overlay = document.createElement('div');
    overlay.id = 'img-crop-overlay';
    overlay.className = 'img-crop-overlay';
    overlay.setAttribute('role', 'dialog');
    overlay.setAttribute('aria-modal', 'true');
    overlay.setAttribute('aria-label', title);

    overlay.innerHTML = `
      <div class="img-crop-card">
        <div class="between img-crop-head">
          <div class="col" style="gap:1px;min-width:0">
            <div class="row" style="gap:6px;align-items:center">
              <strong class="small trunc-1">${esc(title)}</strong>
              ${isBatch ? '<span class="badge mono" id="icr-counter">1/' + loadedItems.length + '</span>' : ''}
            </div>
            <span class="tiny muted">Arraste para posicionar · pinça ou controle para ampliar</span>
          </div>
          <button type="button" class="btn btn-icon" id="icr-close" aria-label="Cancelar">${icon('x', 16)}</button>
        </div>

        ${previewBlockHtml(previewMode)}

        <div class="img-crop-stage-wrap">
          ${isBatch ? `<button type="button" class="icr-nav-btn is-prev" id="icr-prev" aria-label="Foto anterior">${icon('chevronLeft', 18)}</button>` : ''}
          <div class="img-crop-frame ${round && aspect === '1:1' ? 'is-round' : ''}" id="icr-frame">
            <canvas class="img-crop-canvas" id="icr-canvas"></canvas>
            <div class="img-crop-grid" aria-hidden="true"></div>
          </div>
          ${isBatch ? `<button type="button" class="icr-nav-btn is-next" id="icr-next" aria-label="Próxima foto">${icon('chevronRight', 18)}</button>` : ''}
        </div>

        ${isBatch ? '<div class="icr-batch-strip" id="icr-strip" role="tablist" aria-label="Fotos selecionadas"></div>' : ''}

        <div class="img-crop-controls col" style="gap:10px">
          <div class="img-crop-zoom-row">
            <button type="button" class="btn btn-xs btn-icon" id="icr-zout" aria-label="Diminuir zoom">−</button>
            <input type="range" class="range-input flex-1" id="icr-zoom" min="100" max="350" step="1" value="100" aria-label="Zoom da foto">
            <button type="button" class="btn btn-xs btn-icon" id="icr-zin" aria-label="Aumentar zoom">+</button>
            <span class="tiny mono primary img-crop-zval" id="icr-zval">100%</span>
          </div>

          <div class="img-crop-aspects" role="radiogroup" aria-label="Proporção do recorte">
            ${CROP_ASPECTS.map((a) => `
              <button type="button" class="img-crop-pill ${a.id === aspect ? 'active' : ''}" data-icr-aspect="${a.id}" aria-pressed="${a.id === aspect}">${esc(a.label)}</button>
            `).join('')}
          </div>
        </div>

        <div class="img-crop-foot">
          <button type="button" class="btn btn-ghost btn-sm" id="icr-reset">Centralizar</button>
          <button type="button" class="btn btn-ghost btn-sm" id="icr-full">${isBatch ? 'Inteira' : 'Usar inteira'}</button>
          <button type="button" class="btn btn-primary btn-sm flex-1" id="icr-apply">${icon('check', 14)} <span id="icr-apply-lbl">${isBatch ? `Adicionar ${loadedItems.length} fotos` : 'Aplicar'}</span></button>
        </div>
      </div>
    `;

    document.body.appendChild(overlay);

    const frame = overlay.querySelector('#icr-frame');
    const canvas = overlay.querySelector('#icr-canvas');
    const zoomInp = overlay.querySelector('#icr-zoom');
    const zoomVal = overlay.querySelector('#icr-zval');
    const stripEl = overlay.querySelector('#icr-strip');
    const counterEl = overlay.querySelector('#icr-counter');
    const applyLbl = overlay.querySelector('#icr-apply-lbl');

    const curItem = () => loadedItems[activeIdx];
    const curState = () => states[activeIdx];
    const imgSize = (it) => ({
      w: it.img.naturalWidth || it.img.width || maxSize,
      h: it.img.naturalHeight || it.img.height || maxSize
    });

    const getRatio = (it, st) => {
      const spec = CROP_ASPECTS.find((a) => a.id === st.aspect);
      if (spec && spec.ratio > 0) return spec.ratio;
      const { w, h } = imgSize(it);
      return Math.max(0.45, Math.min(2.2, w / h));
    };

    const getBoxSize = () => ({
      w: Math.max(120, frame.clientWidth || frame.getBoundingClientRect().width || 280),
      h: Math.max(120, frame.clientHeight || frame.getBoundingClientRect().height || 280)
    });

    const syncAspectPills = () => {
      const st = curState();
      overlay.querySelectorAll('[data-icr-aspect]').forEach((b) => {
        const on = b.dataset.icrAspect === st.aspect;
        b.classList.toggle('active', on);
        b.setAttribute('aria-pressed', String(on));
      });
    };

    const syncFrameAspect = () => {
      const it = curItem();
      const st = curState();
      const ratio = getRatio(it, st);
      const maxW = Math.min(320, Math.max(210, window.innerWidth - (isBatch ? 92 : 56)));
      const maxH = Math.min(isBatch ? 270 : 320, Math.max(180, Math.round(window.innerHeight * (previewMode ? 0.34 : 0.42))));
      let w = maxW;
      let h = w / ratio;
      if (h > maxH) {
        h = maxH;
        w = h * ratio;
      }
      frame.style.width = `${Math.round(w)}px`;
      frame.style.height = `${Math.round(h)}px`;
      frame.classList.toggle('is-round', Boolean(round && st.aspect === '1:1'));
    };

    const paint = () => {
      const it = curItem();
      const st = curState();
      const { w: imgW, h: imgH } = imgSize(it);
      const { w, h } = getBoxSize();
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      const cw = Math.max(1, Math.round(w * dpr));
      const ch = Math.max(1, Math.round(h * dpr));
      if (canvas.width !== cw || canvas.height !== ch) {
        canvas.width = cw;
        canvas.height = ch;
      }
      const { maxTx, maxTy } = computeCoverMetrics(imgW, imgH, w, h, st.zoom);
      const clamped = clampPan(st.tx, st.ty, maxTx, maxTy);
      st.tx = clamped.tx;
      st.ty = clamped.ty;

      const rect = st.useFull
        ? { sx: 0, sy: 0, sw: imgW, sh: imgH }
        : computeCropRect(imgW, imgH, w, h, st.zoom, st.tx, st.ty);
      drawCanvasCover(canvas, it.img, rect);

      if (previewMode === 'cover') {
        drawCanvasCover(overlay.querySelector('#icr-prev-cover'), it.img, rect);
      } else if (previewMode === 'avatar') {
        drawCanvasCover(overlay.querySelector('#icr-prev-sq'), it.img, rect);
        drawCanvasCover(overlay.querySelector('#icr-prev-rd'), it.img, rect);
      }

      const pct = Math.round(st.zoom * 100);
      zoomInp.value = String(pct);
      zoomVal.textContent = `${pct}%`;
    };

    const renderStrip = () => {
      if (!stripEl) return;
      stripEl.innerHTML = loadedItems.map((it, i) => `
        <div class="icr-strip-item ${i === activeIdx ? 'active' : ''}">
          <button type="button" class="icr-strip-hit" data-icr-idx="${i}" aria-label="Editar foto ${i + 1}">
            <img src="${esc(it.src)}" alt="">
          </button>
          <button type="button" class="icr-strip-del" data-icr-rm="${i}" aria-label="Remover foto ${i + 1}">✕</button>
        </div>
      `).join('');
      if (counterEl) counterEl.textContent = `${activeIdx + 1}/${loadedItems.length}`;
      if (applyLbl) applyLbl.textContent = loadedItems.length === 1 ? 'Adicionar foto' : `Adicionar ${loadedItems.length} fotos`;
      stripEl.querySelectorAll('[data-icr-idx]').forEach((b) => {
        b.onclick = () => {
          activeIdx = Number(b.dataset.icrIdx) || 0;
          syncAspectPills();
          syncFrameAspect();
          renderStrip();
          paint();
        };
      });
      stripEl.querySelectorAll('[data-icr-rm]').forEach((b) => {
        b.onclick = () => {
          const ri = Number(b.dataset.icrRm);
          const [removed] = loadedItems.splice(ri, 1);
          states.splice(ri, 1);
          removed?.cleanup?.();
          if (!loadedItems.length) {
            finishCancel();
            return;
          }
          activeIdx = Math.min(activeIdx, loadedItems.length - 1);
          syncAspectPills();
          syncFrameAspect();
          renderStrip();
          paint();
        };
      });
      const prevBtn = overlay.querySelector('#icr-prev');
      const nextBtn = overlay.querySelector('#icr-next');
      if (prevBtn) prevBtn.disabled = loadedItems.length <= 1;
      if (nextBtn) nextBtn.disabled = loadedItems.length <= 1;
    };

    const setZoom = (nextZoom) => {
      const st = curState();
      st.useFull = false;
      st.zoom = Math.max(1, Math.min(3.5, Number(nextZoom) || 1));
      paint();
    };

    syncFrameAspect();
    renderStrip();
    requestAnimationFrame(paint);

    // Gestos: arrastar com 1 dedo/mouse + pinça com 2 dedos + roda do mouse
    const activePointers = new Map();
    let dragStart = null;
    let pinchStart = null;

    const onPointerDown = (e) => {
      e.preventDefault();
      frame.setPointerCapture?.(e.pointerId);
      activePointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
      frame.classList.add('is-dragging');
      const st = curState();
      st.useFull = false;
      if (activePointers.size === 1) {
        dragStart = { x: e.clientX, y: e.clientY, tx: st.tx, ty: st.ty };
        pinchStart = null;
      } else if (activePointers.size === 2) {
        const pts = [...activePointers.values()];
        const dist = Math.hypot(pts[1].x - pts[0].x, pts[1].y - pts[0].y);
        pinchStart = { dist: Math.max(1, dist), zoom: st.zoom };
        dragStart = null;
      }
    };

    const onPointerMove = (e) => {
      if (!activePointers.has(e.pointerId)) return;
      activePointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
      const st = curState();
      if (activePointers.size === 2 && pinchStart) {
        const pts = [...activePointers.values()];
        const dist = Math.hypot(pts[1].x - pts[0].x, pts[1].y - pts[0].y);
        setZoom(pinchStart.zoom * (dist / pinchStart.dist));
      } else if (activePointers.size === 1 && dragStart) {
        st.tx = dragStart.tx + (e.clientX - dragStart.x);
        st.ty = dragStart.ty + (e.clientY - dragStart.y);
        paint();
      }
    };

    const onPointerEnd = (e) => {
      activePointers.delete(e.pointerId);
      const st = curState();
      if (activePointers.size === 0) {
        frame.classList.remove('is-dragging');
        dragStart = null;
        pinchStart = null;
      } else if (activePointers.size === 1) {
        const [pt] = activePointers.values();
        dragStart = { x: pt.x, y: pt.y, tx: st.tx, ty: st.ty };
        pinchStart = null;
      }
    };

    const onWheel = (e) => {
      e.preventDefault();
      setZoom(curState().zoom + (e.deltaY < 0 ? 0.12 : -0.12));
    };

    const onKeyDown = (e) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        finishCancel();
      }
    };

    const cleanupAll = () => {
      window.removeEventListener('keydown', onKeyDown, true);
      window.removeEventListener('resize', onResize);
      overlay.remove();
      loadedItems.forEach((it) => it?.cleanup?.());
    };

    const onResize = () => {
      syncFrameAspect();
      paint();
    };

    const finishCancel = () => {
      cleanupAll();
      const err = new Error('Edição de foto cancelada.');
      err.cancelled = true;
      reject(err);
    };

    frame.addEventListener('pointerdown', onPointerDown);
    frame.addEventListener('pointermove', onPointerMove);
    frame.addEventListener('pointerup', onPointerEnd);
    frame.addEventListener('pointercancel', onPointerEnd);
    frame.addEventListener('wheel', onWheel, { passive: false });
    window.addEventListener('keydown', onKeyDown, true);
    window.addEventListener('resize', onResize);

    if (isBatch) {
      overlay.querySelector('#icr-prev')?.addEventListener('click', () => {
        activeIdx = (activeIdx - 1 + loadedItems.length) % loadedItems.length;
        syncAspectPills();
        syncFrameAspect();
        renderStrip();
        paint();
      });
      overlay.querySelector('#icr-next')?.addEventListener('click', () => {
        activeIdx = (activeIdx + 1) % loadedItems.length;
        syncAspectPills();
        syncFrameAspect();
        renderStrip();
        paint();
      });
    }

    zoomInp.addEventListener('input', () => setZoom(Number(zoomInp.value) / 100));
    overlay.querySelector('#icr-zout').addEventListener('click', () => setZoom(curState().zoom - 0.2));
    overlay.querySelector('#icr-zin').addEventListener('click', () => setZoom(curState().zoom + 0.2));
    overlay.querySelector('#icr-reset').addEventListener('click', () => {
      const st = curState();
      st.useFull = false;
      st.zoom = 1;
      st.tx = 0;
      st.ty = 0;
      paint();
    });
    overlay.querySelector('#icr-close').addEventListener('click', finishCancel);
    overlay.addEventListener('click', (e) => {
      if (e.target === overlay) finishCancel();
    });

    overlay.querySelectorAll('[data-icr-aspect]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const st = curState();
        st.useFull = false;
        st.aspect = btn.dataset.icrAspect || 'free';
        st.tx = 0;
        st.ty = 0;
        syncAspectPills();
        syncFrameAspect();
        paint();
      });
    });

    overlay.querySelector('#icr-full').addEventListener('click', () => {
      if (!isBatch) {
        const it = curItem();
        const { w: imgW, h: imgH } = imgSize(it);
        const out = renderCroppedDataUrl(it.img, { sx: 0, sy: 0, sw: imgW, sh: imgH }, maxSize, quality);
        cleanupAll();
        if (out) resolve([out]);
        else reject(new Error('Não foi possível processar a imagem.'));
        return;
      }
      curState().useFull = true;
      paint();
    });

    overlay.querySelector('#icr-apply').addEventListener('click', () => {
      const outputs = [];
      for (let i = 0; i < loadedItems.length; i++) {
        const it = loadedItems[i];
        const st = states[i];
        const { w: imgW, h: imgH } = imgSize(it);
        const ratio = getRatio(it, st);
        const refW = 300;
        const refH = refW / ratio;
        const rect = st.useFull
          ? { sx: 0, sy: 0, sw: imgW, sh: imgH }
          : (i === activeIdx
            ? computeCropRect(imgW, imgH, getBoxSize().w, getBoxSize().h, st.zoom, st.tx, st.ty)
            : computeCropRect(imgW, imgH, refW, refH, st.zoom, st.tx, st.ty));
        const url = renderCroppedDataUrl(it.img, rect, maxSize, quality);
        if (url) outputs.push(url);
      }
      cleanupAll();
      if (outputs.length) resolve(outputs);
      else reject(new Error('Não foi possível recortar a imagem.'));
    });
  });
}

/**
 * Abre o editor visual de recorte, zoom e posição para 1 arquivo.
 * Resolve com o DataURL recortado; rejeita com `{ cancelled: true }` se cancelado.
 */
export function openImageCropper(file, options = {}) {
  return loadFileToImage(file)
    .then((loaded) => openCropperSession([loaded], options))
    .then((list) => list[0] || '');
}

/**
 * Abre o editor visual em lote estilo Instagram para 1 ou mais arquivos.
 * Resolve com o array de DataURLs recortados.
 */
export async function openMultiImageCropper(files, options = {}) {
  const list = Array.from(files || []).filter(Boolean);
  if (!list.length) return [];
  if (list.length === 1) {
    const one = await openImageCropper(list[0], options);
    return one ? [one] : [];
  }
  const loaded = [];
  for (const f of list) {
    try {
      loaded.push(await loadFileToImage(f));
    } catch { /* ignora arquivo ilegível */ }
  }
  if (!loaded.length) throw new Error('Nenhuma imagem válida foi selecionada.');
  return openCropperSession(loaded, options);
}
