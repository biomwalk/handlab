// Finger order is the same as CastKeys and the native keyboard mask.
// Store offsets from the left base so a sweep to 0 or 100 is reversible.
export class CurlSettings {
  base = 55
  offsets = [0, 0, 0, 0, 0]
  right = 66

  restore(values) {
    if (
      !Array.isArray(values) ||
      values.length !== 7 ||
      !values.every(
        (v, i) => Number.isInteger(v) && v <= 100 && v >= (i < 2 ? 0 : -100),
      )
    )
      return false
    this.base = values[0]
    this.right = values[1]
    this.offsets = values.slice(2)
    return true
  }
  get saved() {
    return [this.base, this.right, ...this.offsets]
  }
  get levels() {
    return [
      ...this.offsets.map((offset) =>
        Math.max(0, Math.min(100, this.base + offset)),
      ),
      this.right,
    ]
  }
  set(index, value) {
    if (index === -1) this.base = value
    else if (index === 5) this.right = value
    else this.offsets[index] = value - this.base
  }
}

export function mountCurlControls(container, save) {
  const labels = [
    'Left hand',
    'Thumb · Q',
    'Index · W',
    'Middle · E',
    'Ring · R',
    'Pinky · D',
    'Right pinky · F',
  ]
  let settings = new CurlSettings()
  const rows = labels.map((name, i) => {
    const label = document.createElement('label')
    const input = document.createElement('input')
    input.type = 'range'
    input.setAttribute(
      'aria-label',
      (i > 0 && i < 6 ? 'Left ' : '') + name + ' sensitivity',
    )
    const output = document.createElement('output')
    label.append(name, input, output)
    container.append(label)
    input.oninput = () => {
      settings.set(i - 1, input.valueAsNumber)
      render()
      save(settings.saved)
    }
    return { input, output }
  })
  let sensitivity
  function render() {
    const levels = settings.levels
    sensitivity = levels.map((value) => value / 100)
    ;[settings.base, ...levels].forEach((value, i) => {
      const { input, output } = rows[i]
      input.value = value
      input.style.setProperty('--v', value + '%')
      output.textContent = value
    })
  }
  render()
  return {
    get sensitivity() {
      return sensitivity
    },
    restore(values) {
      if (settings.restore(values)) render()
    },
    reset() {
      settings = new CurlSettings()
      render()
      save(settings.saved)
    },
  }
}
