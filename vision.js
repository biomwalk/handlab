import {
  FilesetResolver,
  HandLandmarker,
  FaceLandmarker,
} from '@mediapipe/tasks-vision'
let files
async function detector(Type, name) {
  files ??= await FilesetResolver.forVisionTasks('/wasm')
  return Type.createFromOptions(files, {
    baseOptions: { modelAssetPath: '/' + name + '.task', delegate: 'CPU' },
    runningMode: 'VIDEO',
    ...(name === 'hand'
      ? {
          numHands: 2,
          minHandDetectionConfidence: 0.55,
          minTrackingConfidence: 0.55,
        }
      : { numFaces: 1 }),
  })
}
export const loadHands = () => detector(HandLandmarker, 'hand')
export const loadFace = () => detector(FaceLandmarker, 'face')
