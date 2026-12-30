import { hands } from '../tracking.js'

// Each detector keeps its own video tracking history. Only run the active
// one per frame, so Mouse never searches for a second palm.
export async function createTrackers(createModel) {
  const dual = await createModel(2)
  const single = await createModel(1)
  return (image, now, mouse) => {
    if (!mouse) return hands(dual.detectForVideo(image, now), false)
    const { landmarks, worldLandmarks } = single.detectForVideo(image, now)
    // In Mouse mode "left" means the casting controls, regardless of label.
    const lm = landmarks[0]
    const world = worldLandmarks[0]
    return { left: lm && world ? { lm, world } : null, right: null }
  }
}
