import { api } from '../api.js';
import { navigate, refreshUser } from '../app.js';
import { html, ic, mount, $, toast, setLoading, showFormError, clearFormError, pwScore } from '../ui.js';

const POINTS = [
  'Report lost or found items in under a minute',
  'Get notified when your item is matched or claimed',
  'Contact details stay private until a claim is verified',
];

export async function render(app, { path, query }) {
  const isLogin = path === '/login';
  const next = safeNext(query.next);
  document.title = `${isLogin ? 'Sign in' : 'Create account'} · LGU Lost & Found`;

  mount(app, html`
  <section class="auth-wrap">
    <div class="auth-visual">
      <img src="/img/campus/campus-lawn-1280.webp" srcset="/img/campus/campus-lawn-640.webp 640w, /img/campus/campus-lawn-1280.webp 1280w, /img/campus/campus-lawn-1920.webp 1920w" sizes="50vw" alt="Green lawns and academic blocks at the Lahore Garrison University campus" decoding="async">
      <span class="eyebrow" style="color:#6ee7b7">LGU Lost &amp; Found</span>
      <h2>${isLogin ? 'Welcome back to campus.' : 'Join the community that returns what\'s lost.'}</h2>
      <p>One place for the whole LGU community to report, search and recover belongings safely.</p>
      <div class="auth-points">${POINTS.map((p) => html`<div>${ic('check')}${p}</div>`)}</div>
      <p class="credit">Photo: Ikhurramshahzad, Wikimedia Commons, CC BY-SA 4.0 (cropped)</p>
    </div>
    <div class="auth-form-side">
      <div class="auth-card">
        <span class="eyebrow">${isLogin ? 'Sign in' : 'Create account'}</span>
        <h1>${isLogin ? 'Good to see you' : 'Let\'s get you set up'}</h1>
        <p class="muted">${isLogin ? 'Sign in to report items, submit claims and track their status.' : 'It\'s free for all LGU students, faculty and staff.'}</p>
        <form id="auth-form" novalidate style="margin-top:1.5rem">
          <div class="form-error" role="alert"></div>
          ${isLogin ? '' : html`
          <div class="field"><label for="name">Full name</label>
            <div class="input-icon">${ic('user')}<input class="input" id="name" name="name" autocomplete="name" required minlength="2" maxlength="80" placeholder="e.g. Ayesha Khan"></div>
            <span class="error-text"></span></div>`}
          <div class="field"><label for="email">Email</label>
            <div class="input-icon">${ic('mail')}<input class="input" id="email" name="email" type="email" autocomplete="email" required maxlength="120" placeholder="you@example.com"></div>
            <span class="error-text"></span></div>
          ${isLogin ? '' : html`
          <div class="row-2">
            <div class="field"><label for="student_id">Student / Employee ID <span class="muted">(optional)</span></label>
              <div class="input-icon">${ic('idcard')}<input class="input" id="student_id" name="student_id" maxlength="40" placeholder="FA-2024-BSCS-000"></div>
              <span class="error-text"></span></div>
            <div class="field"><label for="phone">Phone <span class="muted">(optional)</span></label>
              <div class="input-icon">${ic('phone')}<input class="input" id="phone" name="phone" type="tel" autocomplete="tel" maxlength="20" placeholder="03xx xxxxxxx"></div>
              <span class="error-text"></span></div>
          </div>`}
          <div class="field"><label for="password">Password</label>
            <div class="input-icon">${ic('lock')}<input class="input" id="password" name="password" type="password" autocomplete="${isLogin ? 'current-password' : 'new-password'}" required ${isLogin ? '' : html`minlength="8"`} placeholder="${isLogin ? 'Your password' : 'At least 8 characters, letters + numbers'}">
              <button type="button" class="toggle-pw" aria-label="Show password">${ic('eye')}</button></div>
            ${isLogin ? '' : html`<div class="pw-meter" id="pw-meter" data-score="0" aria-hidden="true"><i></i><i></i><i></i><i></i></div>`}
            <span class="error-text"></span></div>
          <button class="btn btn-primary btn-lg btn-block" type="submit" style="margin-top:.5rem">${isLogin ? 'Sign in' : 'Create account'} ${ic('arrow', 'arrow')}</button>
        </form>
        <p class="auth-switch">${isLogin
          ? html`New to LGU Lost &amp; Found? <a href="/register${next !== '/dashboard' ? `?next=${encodeURIComponent(next)}` : ''}">Create an account</a>`
          : html`Already have an account? <a href="/login${next !== '/dashboard' ? `?next=${encodeURIComponent(next)}` : ''}">Sign in</a>`}</p>
      </div>
    </div>
  </section>`);

  const form = $('#auth-form');
  const pw = form.password;
  $('.toggle-pw', form).addEventListener('click', (e) => {
    const show = pw.type === 'password';
    pw.type = show ? 'text' : 'password';
    e.currentTarget.setAttribute('aria-label', show ? 'Hide password' : 'Show password');
    e.currentTarget.innerHTML = ic(show ? 'eyeOff' : 'eye');
  });
  if (!isLogin) pw.addEventListener('input', () => { $('#pw-meter').dataset.score = pwScore(pw.value); });

  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    clearFormError(form);
    const data = Object.fromEntries(new FormData(form));
    if (!data.email?.trim()) return showFormError(form, { field: 'email', message: 'Email is required' });
    if (!data.password) return showFormError(form, { field: 'password', message: 'Password is required' });
    const btn = form.querySelector('[type=submit]');
    setLoading(btn, true);
    try {
      const { user } = await api.post(isLogin ? '/auth/login' : '/auth/register', data);
      await refreshUser();
      toast(isLogin ? `Welcome back, ${user.role === 'admin' ? user.name : user.name.split(' ')[0]}!` : 'Account created. Welcome aboard!');
      navigate(isLogin && user.role === 'admin' && next === '/dashboard' ? '/admin' : next, { replace: true });
    } catch (err) {
      showFormError(form, err);
    } finally { setLoading(btn, false); }
  });
}

/** Only allow same-site relative redirects after sign-in. */
function safeNext(next) {
  return typeof next === 'string' && next.startsWith('/') && !next.startsWith('//') && !next.startsWith('/\\') ? next : '/dashboard';
}
