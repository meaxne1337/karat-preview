// Общая проверка заявки: используется и в браузере, и на сервере.
// Возвращает { ok, values, errors } — errors: { field: 'код ошибки' }.

export const CONSULT_ID = 'consult';
export const COMMENT_MAX = 1000;

export const ERROR_TEXT = {
  name_invalid: 'Укажите имя в одну строку, до 80 символов.',
  phone_required: 'Укажите телефон, чтобы мастер мог перезвонить.',
  phone_invalid: 'Проверьте номер: нужен российский номер из 10 цифр после +7 или 8.',
  service_required: 'Выберите услугу или вариант «Нужна консультация».',
  service_invalid: 'Выберите услугу из списка.',
  date_invalid: 'Выберите сегодняшнюю или будущую дату.',
  time_invalid: 'Укажите время в формате ЧЧ:ММ.',
  comment_too_long: `Комментарий слишком длинный: не больше ${COMMENT_MAX} символов.`,
  privacy_required: 'Подтвердите ознакомление с политикой конфиденциальности.',
  consent_required: 'Дайте согласие на обработку персональных данных для связи по заявке.',
};

// +7 999 123-45-67, 8 (999) 123 45 67, 9991234567 → +79991234567
export function normalizePhone(raw) {
  const digits = String(raw ?? '').replace(/\D/g, '');
  if (digits.length === 10) return '+7' + digits;
  if (digits.length === 11 && (digits[0] === '7' || digits[0] === '8')) return '+7' + digits.slice(1);
  return null;
}

export function formatPhone(e164) {
  const d = e164.slice(2);
  return `+7 ${d.slice(0, 3)} ${d.slice(3, 6)}-${d.slice(6, 8)}-${d.slice(8, 10)}`;
}

/**
 * @param {{phone?: string, name?: string, service?: string, comment?: string, privacy?: boolean|string, consent?: boolean|string}} input
 * @param {Set<string>|string[]} serviceIds — допустимые id услуг (без 'consult')
 */
export function validateLead(input, serviceIds) {
  const ids = serviceIds instanceof Set ? serviceIds : new Set(serviceIds);
  const errors = {};
  const name = String(input?.name ?? '').trim();
  if (name.length > 80 || /[\u0000-\u001f\u007f\u2028\u2029]/.test(name)) errors.name = 'name_invalid';
  const phoneRaw = String(input?.phone ?? '').trim();
  const service = String(input?.service ?? '').trim();
  // Убираем управляющие символы, сохраняя переводы строк
  const comment = String(input?.comment ?? '')
    .replace(/[\u0000-\u0009\u000B\u000C\u000E-\u001F\u007F]/g, '')
    .trim();
  const isChecked = value => value === true || value === 'on' || value === 'true';
  const privacy = isChecked(input?.privacy);
  const consent = isChecked(input?.consent);

  let phone = null;
  if (!phoneRaw) errors.phone = 'phone_required';
  else {
    phone = normalizePhone(phoneRaw);
    if (!phone) errors.phone = 'phone_invalid';
  }

  if (!service) errors.service = 'service_required';
  else if (service !== CONSULT_ID && !ids.has(service)) errors.service = 'service_invalid';

  const date = String(input?.date || '');
  const time = String(input?.time || '');
  if (date) {
    const parsed = new Date(date + 'T12:00:00Z');
    const today = new Intl.DateTimeFormat('sv-SE', { timeZone: 'Europe/Moscow' }).format(new Date());
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || !Number.isFinite(parsed.getTime()) || parsed.toISOString().slice(0, 10) !== date || date < today) errors.date = 'date_invalid';
  }
  if (time && !/^(?:[01]\d|2[0-3]):[0-5]\d$/.test(time)) errors.time = 'time_invalid';

  if (comment.length > COMMENT_MAX) errors.comment = 'comment_too_long';
  if (!privacy) errors.privacy = 'privacy_required';
  if (!consent) errors.consent = 'consent_required';

  return {
    ok: Object.keys(errors).length === 0,
    values: { phone, name, service, comment, date, time, privacy, consent },
    errors,
  };
}
