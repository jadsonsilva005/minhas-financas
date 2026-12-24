// Login e gravação na nuvem. O resto do aplicativo (app.js) só é aberto depois de entrar.
{
const COLS = ['contas', 'cartoes', 'categorias', 'lancs', 'fixos', 'limites', 'agenda'];
const ent = document.querySelector('#entrada'), marca = '<p class="marca"><i class="ph ph-wallet"></i>Minhas finanças</p>';
const ERROS = { 'auth/invalid-credential': 'E-mail ou senha errados.', 'auth/wrong-password': 'E-mail ou senha errados.', 'auth/user-not-found': 'E-mail ou senha errados.', 'auth/invalid-email': 'Confira o e-mail.', 'auth/email-already-in-use': 'Este e-mail já tem conta. Toque em “Já tenho conta”.', 'auth/weak-password': 'Use uma senha maior, com pelo menos 8 letras ou números.', 'auth/password-does-not-meet-requirements': 'Use uma senha mais forte, com letras e números.', 'auth/too-many-requests': 'Muitas tentativas. Espere alguns minutos.', 'auth/network-request-failed': 'Sem internet. Tente de novo.', 'auth/operation-not-allowed': 'Novas contas estão bloqueadas.', 'auth/admin-restricted-operation': 'Novas contas estão bloqueadas.' };
let instalar = null;
addEventListener('beforeinstallprompt', e => { e.preventDefault(); instalar = e; });
if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(() => {});

function telaEntrar(auth, modo = 'entrar') {
  const T = { entrar: ['Entre para ver suas contas.', 'Entrar'], criar: ['Crie seu login. Use o mesmo no celular e no computador.', 'Criar conta'], senha: ['Coloque seu e-mail. Vamos mandar um link para criar outra senha.', 'Mandar link'] }[modo];
  ent.innerHTML = `${marca}<p class="mut">${T[0]}</p><form><label>E-mail<input id="e-email" name="email" type="email" autocomplete="username" required></label>${modo === 'senha' ? '' : `<label>Senha<input id="e-senha" name="senha" type="password" minlength="${modo === 'criar' ? 8 : 1}" autocomplete="${modo === 'criar' ? 'new-password' : 'current-password'}" required></label>`}${modo === 'criar' ? '<label>Repita a senha<input id="e-senha2" name="senha2" type="password" autocomplete="new-password" required></label>' : ''}<p class="erro" role="alert"></p><button class="b p">${T[1]}</button></form>${modo === 'entrar' ? '<button type="button" class="link" data-m="criar">Criar minha conta</button><button type="button" class="link" data-m="senha">Esqueci a senha</button>' : '<button type="button" class="link" data-m="entrar">Já tenho conta</button>'}`;
  ent.querySelectorAll('[data-m]').forEach(b => b.onclick = () => telaEntrar(auth, b.dataset.m));
  const f = ent.querySelector('form'), er = f.querySelector('.erro'), bt = f.querySelector('button');
  f.onsubmit = async e => {
    e.preventDefault(); e.stopPropagation(); er.textContent = '';
    const email = f.email.value.trim();
    if (modo === 'criar' && f.senha.value !== f.senha2.value) { er.textContent = 'As duas senhas estão diferentes.'; return; }
    bt.disabled = true;
    try {
      if (modo === 'entrar') await auth.signInWithEmailAndPassword(email, f.senha.value);
      else if (modo === 'criar') await auth.createUserWithEmailAndPassword(email, f.senha.value);
      else { await auth.sendPasswordResetEmail(email); er.textContent = 'Se este e-mail tiver conta, o link chega em instantes. Olhe também o spam.'; }
    } catch (x) { er.textContent = ERROS[x.code] || 'Não deu certo. Tente de novo.'; }
    bt.disabled = false;
  };
}

function abrirApp(auth, fs, user) {
  const base = fs.collection('usuarios').doc(user.uid);
  // sem internet a gravação fica guardada no aparelho e sobe depois
  const espera = p => { p.catch(() => {}); return navigator.onLine ? Promise.race([p, new Promise(r => setTimeout(r, 4000))]) : Promise.resolve(); };
  const db = {
    doc(c) { const [a, b] = c.split('/'), r = base.collection(a).doc(b); return { set: d => espera(r.set(d)), delete: () => espera(r.delete()) }; },
    collection: c => ({ onSnapshot: (ok, erro) => base.collection(c).onSnapshot({ includeMetadataChanges: true }, s => ok({ docs: s.docs, metadata: { fromCache: s.metadata.fromCache && navigator.onLine } }), erro) }),
  };
  const downloads = { async save({ filename, data }) { const a = document.createElement('a'), u = URL.createObjectURL(new Blob([data])); a.href = u; a.download = filename; document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(u), 5000); } };
  window.claude = { use: async n => ({ db, downloads })[n] || null };
  window.nuvem = {
    email: user.email,
    sair: async () => { await auth.signOut(); try { await fs.terminate(); await fs.clearPersistence(); } catch {} location.reload(); },
    podeInstalar: () => !!instalar, instalado: () => matchMedia('(display-mode: standalone)').matches || navigator.standalone === true,
    instalar: async () => { const i = instalar; instalar = null; await i?.prompt(); },
    async restaurar(txt) {
      const j = JSON.parse(txt), ops = [];
      for (const c of COLS) for (const [id, d] of Object.entries(j?.[c] || {})) { if (!/^[\w~.-]{1,120}$/.test(id) || !d || typeof d !== 'object' || Array.isArray(d)) throw new Error('arquivo'); ops.push([c, id, d]); }
      if (!ops.length) throw new Error('arquivo');
      for (let i = 0; i < ops.length; i += 400) { const b = fs.batch(); for (const [c, id, d] of ops.slice(i, i + 400)) b.set(base.collection(c).doc(id), d); await b.commit(); }
      return ops.length;
    },
  };
  document.body.classList.remove('fora'); ent.innerHTML = '';
  const s = document.createElement('script'); s.src = 'app.js'; document.body.append(s);
}

if (!window.CONFIG) ent.innerHTML = `${marca}<p>O aplicativo ainda não foi ligado à nuvem.</p>`;
else {
  firebase.initializeApp(window.CONFIG);
  const auth = firebase.auth(), fs = firebase.firestore();
  auth.languageCode = 'pt-BR';
  let aberto = false;
  fs.enablePersistence({ synchronizeTabs: true }).catch(() => {}).then(() => auth.onAuthStateChanged(u => {
    if (u && !aberto) { aberto = true; abrirApp(auth, fs, u); }
    else if (!u && aberto) location.reload();
    else if (!u) telaEntrar(auth);
  }));
}
}
