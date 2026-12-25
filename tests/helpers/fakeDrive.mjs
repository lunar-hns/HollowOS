/** API do Google Drive em memória (só o que o app usa), instalada em globalThis.fetch. */
export function installFakeDrive() {
  const files = new Map();
  let seq = 0;
  let tick = 0;
  const meta = (f) => ({ id: f.id, name: f.name, modifiedTime: f.modifiedTime });
  const ok = (body) => ({ ok: true, status: 200, json: async () => body, blob: async () => new Blob([body]) });

  globalThis.fetch = async (url, opts = {}) => {
    const u = new URL(url);
    const method = opts.method || 'GET';
    if (u.pathname === '/drive/v3/files' && method === 'GET') {
      const q = u.searchParams.get('q');
      const exact = /name='([^']+)'/.exec(q);
      const prefix = /name contains '([^']+)'/.exec(q);
      const list = [...files.values()].filter((f) => (exact ? f.name === exact[1] : f.name.includes(prefix[1])));
      return ok({ files: list.map(meta) });
    }
    if (u.pathname.startsWith('/drive/v3/files/')) {
      return ok(JSON.parse(files.get(decodeURIComponent(u.pathname.split('/').pop())).body));
    }
    if (u.pathname === '/upload/drive/v3/files' && method === 'POST') {
      const parts = [...opts.body.entries()];
      const md = JSON.parse(await parts[0][1].text());
      const f = { id: `f${++seq}`, name: md.name, body: await parts[1][1].text(), modifiedTime: `t${++tick}` };
      files.set(f.id, f);
      return ok(meta(f));
    }
    if (u.pathname.startsWith('/upload/drive/v3/files/') && method === 'PATCH') {
      const f = files.get(decodeURIComponent(u.pathname.split('/').pop()));
      f.body = opts.body;
      f.modifiedTime = `t${++tick}`;
      return ok(meta(f));
    }
    throw new Error(`fetch inesperado: ${method} ${url}`);
  };

  return {
    files,
    byName: (name) => [...files.values()].find((f) => f.name === name),
    /** Simula outro aparelho alterando o arquivo principal. */
    editRemote(name, mutate) {
      const f = [...files.values()].find((x) => x.name === name);
      const data = JSON.parse(f.body);
      mutate(data);
      f.body = JSON.stringify(data);
      f.modifiedTime = `t${++tick}`;
    }
  };
}

export const fakeGoogleIdentity = {
  accounts: {
    oauth2: {
      initTokenClient: ({ callback }) => ({ requestAccessToken: () => callback({ access_token: 'tok', expires_in: 3600 }) }),
      revoke() {}
    }
  }
};
