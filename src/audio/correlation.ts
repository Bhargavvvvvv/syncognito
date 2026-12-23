import FFT from 'fft.js'

// Zero padding prevents the end of one clip wrapping around to its start.
// Keep only the most recently needed transform per envelope. Scratch space
// is shared between pairs and released with the sync worker.
const spectra = new WeakMap<Float32Array, Float64Array>()
let scratch: ReturnType<typeof workspace> | undefined
function workspace(size: number) {
  return {
    fft: new FFT(size),
    input: new Float64Array(size),
    product: new Float64Array(2 * size),
    result: new Float64Array(2 * size),
  }
}

function spectrum(levels: Float32Array, { fft, input }: ReturnType<typeof workspace>) {
  let values = spectra.get(levels)
  if (!values || values.length !== 2 * input.length) {
    values = new Float64Array(2 * input.length)
    input.set(levels)
    input.fill(0, levels.length)
    fft.realTransform(values, input)
    spectra.set(levels, values)
  }
  return values
}

// Inverse FFT of A times conjugate(B) gives the unnormalized dot products
// for every lag. The caller still normalizes using each overlap's own means.
export function lagProducts(a: Float32Array, b: Float32Array) {
  const size = 2 ** Math.ceil(Math.log2(a.length + b.length - 1))
  if (!scratch || scratch.input.length !== size) scratch = workspace(size)
  const { fft, product, result } = scratch
  const x = spectrum(a, scratch),
    y = spectrum(b, scratch)
  for (let i = 0; i <= size; i += 2) {
    product[i] = x[i] * y[i] + x[i + 1] * y[i + 1]
    product[i + 1] = x[i + 1] * y[i] - x[i] * y[i + 1]
  }
  fft.completeSpectrum(product)
  fft.inverseTransform(result, product)
  return (lag: number) => result[2 * (lag < 0 ? size + lag : lag)]
}
