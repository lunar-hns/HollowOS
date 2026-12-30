/**
 * Editor interativo de fotos (redimensionar/zoom + reposicionar/arrastar + proporção)
 * usado automaticamente ao adicionar qualquer foto no app (perfis, capas, murais, fundos, pratos).
 * Renderiza em overlay próprio acima de qualquer modal aberto sem fechar o formulário por baixo.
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

function loadFileToImage(file) {
  return new Promise((resolve, reject) => {
    const readWithReader = () => {
      const reader = new FileReader();
      reader.onerror = () => reject(new Error('Não foi possível ler a imagem.'));
      reader.onload = () => {
        const img = new Image();
        img.onload = () => resolve({ img, cleanup: () => {} });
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
        img.onload = () => resolve({ img, cleanup: () => URL.revokeObjectURL(objUrl) });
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

/**
 * Abre o editor visual de recorte, zoom e posição para o arquivo escolhido.
 * Resolve com o DataURL recortado (ou imagem inteira se tocar em "Usar inteira").
 * Rejeita com `{ cancelled: true }` se o usuário cancelar.
 */
export function openImageCropper(file, {
  maxSize = 1280,
  quality = 0.82,
  aspect = 'free',
  round = false,
  title = 'Ajustar foto'
} = {}) {
  return loadFileToImage(file).then(({ img, cleanup }) => new Promise((resolve, reject) => {
    const imgW = img.naturalWidth || img.width || maxSize;
    const imgH = img.naturalHeight || img.height || maxSize;
    let curAspect = CROP_ASPECTS.some((a) => a.id === aspect) ? aspect : 'free';
    let zoom = 1;
    let tx = 0;
    let ty = 0;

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
            <strong class="small trunc-1">${esc(title)}</strong>
            <span class="tiny muted">Arraste para posicionar · pinça ou controle para ampliar</span>
          </div>
          <button type="button" class="btn btn-icon" id="icr-close" aria-label="Cancelar">${icon('x', 16)}</button>
        </div>

        <div class="img-crop-stage-wrap">
          <div class="img-crop-frame ${round && curAspect === '1:1' ? 'is-round' : ''}" id="icr-frame">
            <img class="img-crop-img" id="icr-img" alt="" draggable="false">
            <div class="img-crop-grid" aria-hidden="true"></div>
          </div>
        </div>

        <div class="img-crop-controls col" style="gap:10px">
          <div class="img-crop-zoom-row">
            <button type="button" class="btn btn-xs btn-icon" id="icr-zout" aria-label="Diminuir zoom">−</button>
            <input type="range" class="range-input flex-1" id="icr-zoom" min="100" max="350" step="1" value="100" aria-label="Zoom da foto">
            <button type="button" class="btn btn-xs btn-icon" id="icr-zin" aria-label="Aumentar zoom">+</button>
            <span class="tiny mono primary img-crop-zval" id="icr-zval">100%</span>
          </div>

          <div class="img-crop-aspects" role="radiogroup" aria-label="Proporção do recorte">
            ${CROP_ASPECTS.map((a) => `
              <button type="button" class="img-crop-pill ${a.id === curAspect ? 'active' : ''}" data-icr-aspect="${a.id}" aria-pressed="${a.id === curAspect}">${esc(a.label)}</button>
            `).join('')}
          </div>
        </div>

        <div class="img-crop-foot">
          <button type="button" class="btn btn-ghost btn-sm" id="icr-reset">Centralizar</button>
          <button type="button" class="btn btn-ghost btn-sm" id="icr-full">Usar inteira</button>
          <button type="button" class="btn btn-primary btn-sm flex-1" id="icr-apply">${icon('check', 14)} Aplicar</button>
        </div>
      </div>
    `;

    document.body.appendChild(overlay);

    const frame = overlay.querySelector('#icr-frame');
    const imgEl = overlay.querySelector('#icr-img');
    const zoomInp = overlay.querySelector('#icr-zoom');
    const zoomVal = overlay.querySelector('#icr-zval');
    imgEl.src = img.src;

    const getRatio = () => {
      const spec = CROP_ASPECTS.find((a) => a.id === curAspect);
      if (spec && spec.ratio > 0) return spec.ratio;
      return Math.max(0.45, Math.min(2.2, imgW / imgH));
    };

    const getBoxSize = () => {
      const r = frame.getBoundingClientRect();
      return { w: Math.max(120, r.width || 280), h: Math.max(120, r.height || 280) };
    };

    const syncFrameAspect = () => {
      const ratio = getRatio();
      const maxW = Math.min(320, Math.max(220, window.innerWidth - 56));
      const maxH = Math.min(340, Math.max(200, Math.round(window.innerHeight * 0.44)));
      let w = maxW;
      let h = w / ratio;
      if (h > maxH) {
        h = maxH;
        w = h * ratio;
      }
      frame.style.width = `${Math.round(w)}px`;
      frame.style.height = `${Math.round(h)}px`;
      frame.classList.toggle('is-round', Boolean(round && curAspect === '1:1'));
    };

    const paint = () => {
      const { w, h } = getBoxSize();
      const { drawW, drawH, maxTx, maxTy } = computeCoverMetrics(imgW, imgH, w, h, zoom);
      const clamped = clampPan(tx, ty, maxTx, maxTy);
      tx = clamped.tx;
      ty = clamped.ty;
      imgEl.style.width = `${drawW.toFixed(2)}px`;
      imgEl.style.height = `${drawH.toFixed(2)}px`;
      imgEl.style.transform = `translate3d(calc(-50% + ${tx.toFixed(2)}px), calc(-50% + ${ty.toFixed(2)}px), 0)`;
      const pct = Math.round(zoom * 100);
      zoomInp.value = String(pct);
      zoomVal.textContent = `${pct}%`;
    };

    const setZoom = (nextZoom) => {
      zoom = Math.max(1, Math.min(3.5, Number(nextZoom) || 1));
      paint();
    };

    syncFrameAspect();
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
      if (activePointers.size === 1) {
        dragStart = { x: e.clientX, y: e.clientY, tx, ty };
        pinchStart = null;
      } else if (activePointers.size === 2) {
        const pts = [...activePointers.values()];
        const dist = Math.hypot(pts[1].x - pts[0].x, pts[1].y - pts[0].y);
        pinchStart = { dist: Math.max(1, dist), zoom };
        dragStart = null;
      }
    };

    const onPointerMove = (e) => {
      if (!activePointers.has(e.pointerId)) return;
      activePointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
      if (activePointers.size === 2 && pinchStart) {
        const pts = [...activePointers.values()];
        const dist = Math.hypot(pts[1].x - pts[0].x, pts[1].y - pts[0].y);
        setZoom(pinchStart.zoom * (dist / pinchStart.dist));
      } else if (activePointers.size === 1 && dragStart) {
        tx = dragStart.tx + (e.clientX - dragStart.x);
        ty = dragStart.ty + (e.clientY - dragStart.y);
        paint();
      }
    };

    const onPointerEnd = (e) => {
      activePointers.delete(e.pointerId);
      if (activePointers.size === 0) {
        frame.classList.remove('is-dragging');
        dragStart = null;
        pinchStart = null;
      } else if (activePointers.size === 1) {
        const [pt] = activePointers.values();
        dragStart = { x: pt.x, y: pt.y, tx, ty };
        pinchStart = null;
      }
    };

    const onWheel = (e) => {
      e.preventDefault();
      setZoom(zoom + (e.deltaY < 0 ? 0.12 : -0.12));
    };

    const onKeyDown = (e) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        finishCancel();
      }
    };

    const closeOverlay = () => {
      window.removeEventListener('keydown', onKeyDown, true);
      window.removeEventListener('resize', onResize);
      overlay.remove();
      cleanup();
    };

    const onResize = () => {
      syncFrameAspect();
      paint();
    };

    const finishCancel = () => {
      closeOverlay();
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

    zoomInp.addEventListener('input', () => setZoom(Number(zoomInp.value) / 100));
    overlay.querySelector('#icr-zout').addEventListener('click', () => setZoom(zoom - 0.2));
    overlay.querySelector('#icr-zin').addEventListener('click', () => setZoom(zoom + 0.2));
    overlay.querySelector('#icr-reset').addEventListener('click', () => {
      zoom = 1;
      tx = 0;
      ty = 0;
      paint();
    });
    overlay.querySelector('#icr-close').addEventListener('click', finishCancel);
    overlay.addEventListener('click', (e) => {
      if (e.target === overlay) finishCancel();
    });

    overlay.querySelectorAll('[data-icr-aspect]').forEach((btn) => {
      btn.addEventListener('click', () => {
        curAspect = btn.dataset.icrAspect || 'free';
        overlay.querySelectorAll('[data-icr-aspect]').forEach((b) => {
          const on = b.dataset.icrAspect === curAspect;
          b.classList.toggle('active', on);
          b.setAttribute('aria-pressed', String(on));
        });
        syncFrameAspect();
        paint();
      });
    });

    overlay.querySelector('#icr-full').addEventListener('click', () => {
      const out = renderCroppedDataUrl(img, { sx: 0, sy: 0, sw: imgW, sh: imgH }, maxSize, quality);
      closeOverlay();
      if (out) resolve(out);
      else reject(new Error('Não foi possível processar a imagem.'));
    });

    overlay.querySelector('#icr-apply').addEventListener('click', () => {
      const { w, h } = getBoxSize();
      const rect = computeCropRect(imgW, imgH, w, h, zoom, tx, ty);
      const out = renderCroppedDataUrl(img, rect, maxSize, quality);
      closeOverlay();
      if (out) resolve(out);
      else reject(new Error('Não foi possível recortar a imagem.'));
    });
  }));
}
