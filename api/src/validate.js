/** A field the caller has to correct. Answered with 400. */
class Invalid extends Error {
  constructor(field, message = `Check the ${field}`) {
    super(message);
    this.name = "Invalid";
  }
}

const text = (max, { required = false, trim = true } = {}) => (value, field) => {
  const result = trim ? value.trim() : value;
  if ((required && !result) || result.length > max) throw new Invalid(field);
  return result;
};

const email = (value, field) => {
  const result = value.trim().toLowerCase();
  if (result.length > 254 || !/^[^\s@<>,;]+@[^\s@<>,;]+\.[a-z]{2,}$/i.test(result)) throw new Invalid(field);
  return result;
};

const COMPANY = { name: text(120, { required: true }), email, city: text(80), position: text(120) };
const TEMPLATE = {
  name: text(80, { required: true }),
  subject: text(160, { required: true }),
  body: text(10000, { required: true, trim: false }),
};

/** Only the listed fields of `body`, each checked. A missing field counts as empty. */
const clean = (rules, body) =>
  Object.fromEntries(Object.entries(rules).map(([field, rule]) => [field, rule(String(body?.[field] ?? ""), field)]));

const isId = (value) => /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(String(value));

module.exports = { Invalid, COMPANY, TEMPLATE, clean, text, isId };
