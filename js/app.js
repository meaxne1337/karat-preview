// Клиентская логика: выбор услуги, запись, карта, закреплённая кнопка и аналитика.
import { validateLead, ERROR_TEXT, formatPhone, normalizePhone, CONSULT_ID } from './validate.js';

const site = JSON.parse(document.getElementById('site-data')?.textContent || '{}');
const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

// ---------------- Аналитика ----------------
// Только технические идентификаторы. Никаких значений полей и контактов.
function initAnalytics() {
  const a = site.analytics;
  if (!a || site.status !== 'production') return;
  if (a.provider === 'yandex' && a.counterId) {
    window.ym =
      window.ym ||
      function () {
        (window.ym.a = window.ym.a || []).push(arguments);
      };
    window.ym.l = Date.now();
    const s = document.createElement('script');
    s.async = true;
    s.src = 'https://mc.yandex.ru/metrika/tag.js';
    document.head.appendChild(s);
    window.ym(a.counterId, 'init', { webvisor: false, clickmap: false, trackLinks: false });
  }
}
function track(name, params = {}) {
  const a = site.analytics;
  if (!a || site.status !== 'production') return;
  if (a.provider === 'yandex' && window.ym) window.ym(a.counterId, 'reachGoal', name, params);
  if (a.provider === 'datalayer') (window.dataLayer = window.dataLayer || []).push({ event: `karat_${name}`, ...params });
}
initAnalytics();

document.addEventListener('click', (e) => {
  const call = e.target.closest('[data-track="call"]');
  if (call) track('call_click', { section: call.dataset.section || 'unknown' });
});

// ---------------- Форма ----------------
const form = document.getElementById('lead-form');
if (form) initForm(form);

function initForm(form) {
  const previewForm = form.dataset.mode === 'preview';
  const phone = form.elements.phone;
  const service = form.elements.service;
  const comment = form.elements.comment;
  const consent = form.elements.consent;
  const submit = document.getElementById('f-submit');
  const status = document.getElementById('form-status');
  const serviceNote = document.getElementById('f-service-note');
  const submitLabel = submit.textContent;
  const serviceIds = [...service.options].map((o) => o.value).filter((v) => v && v !== CONSULT_ID);
  const fields = { phone, service, comment, consent };
  let attempted = false;
  let sending = false;

  const values = () => ({
    phone: phone.value,
    service: service.value,
    comment: comment.value,
    consent: consent.checked,
  });

  function setError(name, code) {
    const el = fields[name];
    const err = document.getElementById(`f-${name}-err`);
    if (code) {
      el.setAttribute('aria-invalid', 'true');
      err.textContent = ERROR_TEXT[code] || 'Проверьте поле.';
      err.hidden = false;
    } else {
      el.removeAttribute('aria-invalid');
      err.textContent = '';
      err.hidden = true;
    }
  }

  function showErrors(errors) {
    for (const name of Object.keys(fields)) setError(name, errors[name]);
  }

  // Повторная проверка поля после первой попытки отправки
  for (const [name, el] of Object.entries(fields)) {
    el.addEventListener(el.type === 'checkbox' || el.tagName === 'SELECT' ? 'change' : 'blur', () => {
      if (!attempted) return;
      setError(name, validateLead(values(), serviceIds).errors[name]);
    });
  }
  phone.addEventListener('blur', () => {
    const n = normalizePhone(phone.value);
    if (n) phone.value = formatPhone(n);
  });

  // Выбор услуги из строки списка
  function selectService(id, { focus = true } = {}) {
    const opt = [...service.options].find((o) => o.value === id);
    if (!opt) return;
    service.value = id;
    serviceNote.textContent = `Выбрана услуга «${opt.textContent}». Её можно изменить в списке.`;
    if (attempted) setError('service', null);
    const target = document.getElementById('booking');
    if (focus) {
      target.scrollIntoView({ behavior: reduceMotion ? 'auto' : 'smooth', block: 'start' });
      // Фокус на первом незаполненном поле, без повторной прокрутки
      setTimeout(() => (phone.value ? service : phone).focus({ preventScroll: true }), reduceMotion ? 0 : 350);
    }
  }
  document.addEventListener('click', (e) => {
    const link = e.target.closest('a[data-service]');
    if (!link) return;
    e.preventDefault();
    selectService(link.dataset.service);
    history.replaceState(null, '', '#booking');
  });
  service.addEventListener('change', () => {
    serviceNote.textContent = '';
  });
  const pre = new URLSearchParams(location.search).get('service');
  if (pre) selectService(pre, { focus: false });

  // Состояния
  function showStatus(kind, html) {
    status.className = `form__status form__status--${kind}`;
    status.innerHTML = html;
    status.hidden = false;
    status.focus({ preventScroll: false });
  }
  function hideStatus() {
    status.hidden = true;
    status.innerHTML = '';
  }
  function setSending(on) {
    sending = on;
    submit.disabled = on;
    submit.setAttribute('aria-busy', on ? 'true' : 'false');
    submit.textContent = on ? 'Отправляем…' : submitLabel;
    form.setAttribute('aria-busy', on ? 'true' : 'false');
  }

  const esc = (s) => String(s).replace(/[&<>"]/g, (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[ch]);
  const callBtn = site.phone
    ? `<a class="btn btn--outline-ink btn--small" href="tel:${esc(site.phone)}" data-track="call" data-section="form_error">Позвонить ${esc(site.phoneDisplay)}</a>`
    : '';

  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    if (sending) return;
    attempted = true;
    const v = validateLead(values(), serviceIds);
    showErrors(v.errors);
    if (!v.ok) {
      hideStatus();
      const first = Object.keys(fields).find((n) => v.errors[n]);
      fields[first].focus();
      return;
    }

    if (previewForm) {
      showStatus('ok', '<h3>Поля заполнены верно</h3><p>Проверка выполнена в браузере.</p>');
      return;
    }

    hideStatus();
    setSending(true);
    let result;
    try {
      const ac = new AbortController();
      const timer = setTimeout(() => ac.abort(), 20000);
      const res = await fetch('/api/lead', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ...values(), website: form.elements.website.value }),
        signal: ac.signal,
      });
      clearTimeout(timer);
      let body = null;
      try {
        body = await res.json();
      } catch {
        /* нет тела */
      }
      result = res.ok && body?.ok ? { ok: true } : { ok: false, code: body?.code || `http_${res.status}`, errors: body?.errors };
    } catch (err) {
      result = { ok: false, code: err?.name === 'AbortError' ? 'client_timeout' : 'network' };
    }
    setSending(false);

    if (result.ok) {
      track('lead_confirmed', { service: v.values.service });
      const svc = service.options[service.selectedIndex].textContent;
      const delivery = site.formMode === 'live' ? 'Заявка поступила в рабочий чат сервиса.' : 'Заявка сохранена у сервиса.';
      showStatus(
        'ok',
        `<h3>Заявка получена</h3>
        <ul class="state-list" role="list">
          <li><span class="mark mark--done" aria-hidden="true">✓</span><span>${delivery} Услуга: ${esc(svc)}.</span></li>
          <li><span class="mark mark--wait" aria-hidden="true"></span><span><strong>Время визита пока не подтверждено.</strong> Мастер свяжется по номеру ${esc(formatPhone(v.values.phone))} и предложит время.</span></li>
        </ul>
        <div class="form__status-actions"><button type="button" class="btn btn--outline-ink btn--small" data-action="new">Отправить ещё одну заявку</button></div>`
      );
      return;
    }

    track('lead_error', { code: result.code });
    if (result.code === 'validation' && result.errors) {
      showErrors(result.errors);
      const first = Object.keys(fields).find((n) => result.errors[n]);
      if (first) fields[first].focus();
      return;
    }
    const msg =
      result.code === 'rate_limited'
        ? 'Слишком много заявок подряд. Подождите несколько минут и попробуйте снова.'
        : result.code === 'network' || result.code === 'client_timeout'
          ? 'Нет связи с сервером. Проверьте интернет и попробуйте ещё раз.'
          : 'Сервис приёма заявок сейчас не ответил.';
    showStatus(
      'error',
      `<h3>Заявка не отправлена</h3><p>${msg} Введённые данные сохранены в форме.</p>${site.phone ? `<p>Можно позвонить: ${esc(site.phoneDisplay)}.</p>` : ''}
      <div class="form__status-actions"><button type="button" class="btn btn--orange btn--small" data-action="retry">Повторить отправку</button>${callBtn}</div>
      <p class="field__hint">Код ошибки: ${esc(result.code)}</p>`
    );
  });

  status.addEventListener('click', (e) => {
    const action = e.target.closest('[data-action]')?.dataset.action;
    if (action === 'retry') form.requestSubmit();
    if (action === 'new') {
      form.reset();
      attempted = false;
      showErrors({});
      serviceNote.textContent = '';
      hideStatus();
      phone.focus();
    }
  });
}

const galleryViewer = document.getElementById('gallery-viewer');
if (galleryViewer && typeof galleryViewer.showModal === 'function') {
  const photo = galleryViewer.querySelector('img');
  const caption = galleryViewer.querySelector('figcaption');
  document.getElementById('work').addEventListener('click', (event) => {
    const link = event.target.closest('[data-gallery-image]');
    if (!link || event.button || event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
    event.preventDefault();
    photo.alt = link.querySelector('img').alt;
    photo.src = link.href;
    caption.textContent = link.closest('figure').querySelector('figcaption').textContent;
    galleryViewer.showModal();
  });
  galleryViewer.querySelector('button').addEventListener('click', () => galleryViewer.close());
  galleryViewer.addEventListener('click', (event) => {
    if (event.target === galleryViewer) galleryViewer.close();
  });
}

// Загружаем виджет Яндекс Карт только при открытии карты.
const map = document.querySelector('[data-map-src]');
if (map) {
  const label = map.querySelector('.contact-map__label');
  const view = map.querySelector('.contact-map__view');
  map.hidden = false;
  map.addEventListener('toggle', () => {
    label.textContent = map.open ? 'Свернуть карту' : 'Показать карту проезда';
    if (!map.open || view.firstChild) return;
    const frame = document.createElement('iframe');
    frame.title = 'Расположение СТО «КАРАТ» на Яндекс Картах';
    frame.referrerPolicy = 'strict-origin-when-cross-origin';
    frame.src = map.dataset.mapSrc;
    view.append(frame);
  });
}

// ---------------- Закреплённая мобильная кнопка ----------------
const sticky = document.getElementById('sticky');
if (sticky && 'IntersectionObserver' in window) {
  // Скрываем, когда видно основное действие первого экрана, форма или подвал
  const watched = ['hero-actions', 'booking'].map((id) => document.getElementById(id)).filter(Boolean);
  const footer = document.querySelector('.footer');
  if (footer) watched.push(footer);
  const visible = new Set();
  const io = new IntersectionObserver(
    (entries) => {
      for (const en of entries) en.isIntersecting ? visible.add(en.target) : visible.delete(en.target);
      sticky.hidden = visible.size > 0;
    },
    { threshold: 0 }
  );
  watched.forEach((el) => io.observe(el));
  // Не заслоняем поля, пока посетитель вводит данные (клавиатура телефона)
  const formEl = document.getElementById('lead-form');
  formEl?.addEventListener('focusin', () => (sticky.hidden = true));
}
