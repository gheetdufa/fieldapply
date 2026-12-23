// Runs inside an isolated Chromium page. Only send schema metadata back to Node.
export function readControls(form, hints) {
  const clean = (v) =>
    String(v ?? '')
      .replace(/\s+/g, ' ')
      .replace(/\s*[*✱]\s*$/, '')
      .trim()
  const text = (node) => clean(node?.textContent)
  function label(node) {
    if (!node) return ''
    const clone = node.cloneNode(true)
    clone
      .querySelectorAll(
        'select,textarea,input,button,script,style,[aria-hidden="true"],[role=listbox],.select-shell,.application-field',
      )
      .forEach((x) => x.remove())
    return text(clone)
  }
  const fields = [],
    groups = new Map()
  const controls = Array.from(
    form.querySelectorAll('input,select,textarea,[contenteditable=true],button[role=checkbox],[role=switch]'),
  )
  for (const [i, el] of controls.entries()) {
    let type =
      el.tagName === 'SELECT'
        ? 'select'
        : el.tagName === 'TEXTAREA'
          ? 'textarea'
          : el.getAttribute('role') === 'combobox'
            ? 'combo'
            : el.type
    if (
      ['hidden', 'submit', 'reset', 'button'].includes(type) &&
      !['checkbox', 'switch'].includes(el.getAttribute('role'))
    )
      continue
    if (type !== 'file' && !el.getClientRects().length) continue
    if (el.disabled) continue
    // React Select inserts a hidden, anonymous required validation input.
    if (
      el.getAttribute('aria-hidden') === 'true' &&
      !el.name &&
      !el.id &&
      el.tabIndex === -1 &&
      el.closest('.select-shell,[class*="-container"]')
    )
      continue
    const hint = Object.hasOwn(hints, el.id)
      ? hints[el.id]
      : Object.hasOwn(hints, el.name)
        ? hints[el.name]
        : null
    const wrapper = el.closest(
      'fieldset,.application-question,.application-field-wrapper,.field,.question,.field-wrapper,[role=group],.checkbox-group,[class*="_fieldEntry"]',
    )
    const heading = wrapper?.querySelector(
      'legend,.application-label,.label,[class*="fieldLabel"],[class*="fieldTitle"]',
    )
    const aria = el
      .getAttribute('aria-labelledby')
      ?.split(' ')
      .map((id) => label(document.getElementById(id)))
      .join(' ')
    const direct = el.labels?.[0]
    const group = ['radio', 'checkbox'].includes(type)
    const fieldLabel = clean(
      hint?.label ||
        (group && label(heading)) ||
        aria ||
        el.getAttribute('aria-label') ||
        label(direct) ||
        label(heading) ||
        '',
    )
    const required = !!(
      hint?.required ||
      el.required ||
      el.getAttribute('aria-required') === 'true' ||
      [heading, direct].some((n) => /[*✱]/.test(n?.textContent ?? '') || n?.querySelector('.required'))
    )
    const sid = el.name || el.id || fieldLabel
    const groupContext = label(wrapper?.querySelector('legend')) || ''
    const help = [
      groupContext !== fieldLabel ? groupContext : '',
      text(wrapper?.querySelector('.description,.field-description,.application-help,.helper-text')),
    ]
      .filter(Boolean)
      .join(' ')
      .slice(0, 1000)
    el.setAttribute('data-fieldapply', String(i))
    const ref = String(i)
    const f = {
      key: 'q:' + sid,
      ref,
      type,
      label: fieldLabel,
      required,
      help,
      multiple: !!hint?.multiple,
      options: [],
    }
    const limits = ['text', 'textarea', 'email', 'tel', 'url'].includes(type)
      ? ['minlength', 'maxlength'].filter((name) => /^\d+$/.test(el.getAttribute(name)))
      : ['number', 'date'].includes(type)
        ? ['min', 'max', 'step'].filter((name) => el.getAttribute(name))
        : []
    if (limits.length) f.limits = Object.fromEntries(limits.map((name) => [name, el.getAttribute(name)]))
    // Do not let an unchecked default, an upload parser or a preselected
    // answer send details the applicant never provided.
    f.populated = group ? el.checked : !!el.value
    if (
      type === 'combo' &&
      el.closest('.select-shell')?.querySelector('.select__single-value,.select__multi-value__label')
    )
      f.populated = true
    if (!fieldLabel && (el.getAttribute('aria-required') === 'true' || el.required)) f.type = 'unsupported'
    if (type === 'file') {
      f.resume =
        /^(resume|resume-upload-input|resume_file|cv)$/i.test(el.id || '') ||
        /^(resume|cv|candidate\.cv)$/i.test(el.name || '') ||
        /^(upload (your )?)?(r[eé]sum[eé](\/cv)?|cv)$/i.test(fieldLabel)
    } else if (group) {
      const option = label(direct) || clean(el.getAttribute('aria-label')) || clean(el.value)
      const k = type + ':' + (el.name || fieldLabel)
      if (groups.has(k)) {
        const existing = groups.get(k)
        existing.options.push(option)
        existing.refs.push(ref)
        existing.required ||= required
        existing.populated ||= f.populated
        if (existing.options.filter((o) => o === option).length > 1) existing.type = 'unsupported'
        continue
      }
      f.options = [option]
      f.refs = [ref]
      f.multiple = type === 'checkbox'
      groups.set(k, f)
    } else if (type === 'select') {
      f.options = Array.from(el.options)
        .filter((o) => o.value !== '' && !o.disabled)
        .map(text)
      f.multiple = el.multiple
    } else if (type === 'combo') {
      f.options = hint?.choices ?? []
    } else if (!['text', 'email', 'tel', 'url', 'number', 'date', 'textarea'].includes(type))
      f.type = 'unsupported'
    fields.push(f)
  }
  for (const f of fields) {
    if (f.type === 'checkbox' && f.options.length === 1) {
      f.type = 'toggle'
      f.options = [f.options[0] === 'on' ? 'Check this box' : f.options[0]]
      f.multiple = false
    }
    if (
      (f.type === 'select' || f.type === 'radio') &&
      (!f.options.length || new Set(f.options).size !== f.options.length)
    )
      f.type = 'unsupported'
  }
  const buttons = Array.from(form.querySelectorAll('button,input[type=submit]')).filter(
    (b) =>
      b.getClientRects().length &&
      (/^(submit (my |your )?application|submit|apply( now)?|send application)$/i.test(text(b) || b.value) ||
        (b.matches('button[type=submit][data-testid=submit-application-form-button]') && text(b) === 'Send')),
  )
  if (buttons.length === 1) buttons[0].setAttribute('data-fa-send', 'true')
  return { fields, submit: buttons.length === 1, method: form.method, action: form.action }
}
