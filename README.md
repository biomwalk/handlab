# Handlab

Handlab turns webcam gestures into controls for a moving-target practice game. Aim with your right index finger, move with a pinch, and curl your left fingers to cast. Try the browser playground with a keyboard and mouse first, or build the optional [Handlab Practice app for macOS](#handlab-practice-for-macos) to test gestures in League of Legends Practice Tool.

![Handlab browser playground in demo mode showing the target, player and gesture controls](docs/playground.png)

## Run the browser playground

Use Node.js 22.12 or later and npm. From a fresh checkout, run these commands.

```sh
git clone https://github.com/biomwalk/handlab.git
cd handlab
npm ci
npm run dev
```

Open [localhost:5173](http://127.0.0.1:5173/) in Chrome. Choose **Try demo** to play without a camera. Choose **Start camera** to try hand tracking. The browser only controls the playground.

## Try a short test

1. Select **Start camera**, allow camera access and hold up both palms. The mirrored left hand should be mint and the right hand purple. If they appear reversed, switch **Settings → Swap hand assignments**.
2. With the left hand open, curl and release each finger five times, one finger at a time. Look for five presses per key. Fold your left thumb across your palm for Q. Curl your left index for W, middle for E, ring for R and pinky for D. Curl your right pinky for F. Increase curl sensitivity for missed presses and decrease it for extra presses.
3. In **Laser**, point your right index finger toward the center dot with your thumb apart. Hold steady until the ring fills. Rotate your wrist to steer the beam. The target turns mint when the crosshair is over it. Press **C** to recenter whenever you change posture. The webcam estimates the angle of your finger relative to that center pose. In **Fingertip**, the cursor follows finger position within the right half of the camera view instead.
   Touch your right thumb and middle fingertip for a simulated left click. A tap sends the mage to your aim point. Hold for 170 ms to steer continuously with your index finger. Release to finish walking to the last destination. If the tracker loses your hand during a hold, movement stops. Separate your fingers before the next tap.

   Curl your left fingers to cast QWER while walking. To shoot separately, pinch your right thumb and index finger. This locks the aim during the shot. Movement clicks do not count toward shooting accuracy.

   In **Try demo**, use the left mouse button or touch to move, hold to steer, QWER to cast, D for a short blink, F for an aimed shot and Space or right-click to shoot.
4. For a comparison, set target speed to zero, try ten shots and note the accuracy. Select **Eyes**. Keep your head still and look at each dot until it moves. Nine dots calibrate the mapping. Four more measure the distance between gaze estimates and targets in CSS pixels. Reset the stats and repeat the drill. Resize or change posture before calibration, then stay in place.

In Laser and Fingertip modes, keep only your left hand in view to cast at the last aim point. Move the mouse over the arena to aim without a right hand. Casts count finger presses, even without an aim point. Hits and accuracy count only aimed shots. Hover over the accuracy value for the shot count. Frame time measures detection and gesture processing, excluding camera capture and display delay. Eye aiming is an estimate from iris landmarks and is sensitive to head movement, glare and image resolution.

## Privacy and scope

Both apps process frames on your device. They do not use the microphone or save camera video. **Stop camera** releases the camera. Only the optional Mac app can send keyboard and mouse input to a focused match. It starts disarmed. The browser and Mac app store sensitivity settings separately.

The first installation needs network access to npm and Google Cloud Storage. The [hand](https://storage.googleapis.com/mediapipe-models/hand_landmarker/hand_landmarker/float16/1/hand_landmarker.task) and [face](https://storage.googleapis.com/mediapipe-models/face_landmarker/face_landmarker/float16/1/face_landmarker.task) models are MediaPipe float16 version 1. The install step runs `prepare.js` to fetch missing models into `public/hand.task` and `public/face.task`, check their SHA-256 digests, and copy the installed MediaPipe runtime into `public/wasm`. The app loads these assets locally at runtime.

## How it works

- `vision.js` and `main.js` load MediaPipe in the browser. `tracking.js`, `curl.js` and `movement.js` handle landmark geometry, finger thresholds, gesture release and pinch detection for both apps.
- `render.js`, `character.js` and `guide.js` draw the browser playground, player and gesture guide. The browser UI uses Lucide icons and DM Sans from Fontsource.
- `mac/main.swift` captures camera frames with AVFoundation and sends them to the bundled WebKit panel. `mac/panel.js` runs the trackers, including optional mouth tracking. The Swift helper checks focus and input availability before posting events. `mac/PracticeSession.swift` handles arming, pausing and gesture release.

## Development checks

Run `npm test` for gesture and calibration math, `npm run build` for the static build, and `npm run check:browser` while the dev server is running on port 5173. The browser check uses installed Chrome with simulated video and scripted landmarks. It does not measure personal tracking accuracy.

## Handlab Practice for macOS

The repository includes the source and build scripts. Build locally on an Apple silicon Mac with macOS 14 or later, Xcode command-line tools and an Apple Development signing identity in Keychain. The app bundles the tracking models and runs without a web server.

After `npm ci`, quit any existing copy of Handlab Practice, then run the following commands from the project root.

```sh
npm run practice:test
npm run practice:build
open "Handlab Practice.app"
```

### Rebuilding on your Mac

Quit Handlab before replacing it with `npm run practice:build`. To stage a build while testing, use `HANDLAB_BUILD_PATH=".build/Handlab Practice.app" npm run practice:build`. The build uses your Apple Development identity from Keychain and checks that an update satisfies the previous signed app's identity requirement before replacing it. Switching from the old ad hoc signature may require one fresh Accessibility grant. Keep the same identity and bundle ID for later updates.

If multiple Apple Development certificates are available, set `HANDLAB_SIGN_IDENTITY` to the desired fingerprint from `security find-identity -v -p codesigning`. If no matching identity is available, the build stops and leaves the installed app intact.

### Testing in Practice Tool

**Touchscreen** maps a small rectangle in the air to the full League window. Choose a calibration method, start the camera and click **Calibrate**. Hold your right index still with your thumb apart until each ring fills.

- **3-inch span** starts at the left edge of your comfortable reach. Move the fingertip three inches right at the same height and depth, then hold again. Use the line below the preview as a size reference. The camera learns the span you demonstrate, so the inches are approximate. Vertical reach follows the window aspect ratio. **Hand range** adjusts the width from 1 to 4 inches around the same center without another calibration.
- **Four corners** lets you trace a larger rectangle clockwise from top left, with perspective correction.

The green outline shows your active area and the purple reticle shows the cursor. Input pauses until calibration finishes. Smoothing still works and the cursor stops at the edges. Keep your hand at the same distance from the camera. Use **Recalibrate** if you change posture or move the camera. Changing modes or restarting the camera clears calibration.

**Curl sensitivity** adjusts the amount of finger bend needed for a press. **Left hand** moves Q, W, E, R and D together while keeping individual adjustments. Change any finger directly to fine-tune it. **Right pinky · F** is independent. Lower numbers require a deeper bend. Each app saves its own curl settings locally. **Reset curls** in Handlab Practice restores 55 on the left and 66 on the right. Both pinkies retain their 20% reduction in required bend. Mouse mode uses the left profile for the casting hand. Pinches and aiming are independent of these sliders. In the browser, expand **Curl sensitivity** under Abilities to find the same settings.

**Select · Left click** under the preview adjusts the right thumb and index pinch in Touchscreen, Laser and Fingertip modes. The slider starts at 75. Raise it to click with a lighter pinch or lower it if you get accidental clicks. Set it to 50 for the original distance. Watch the Select indicator while disarmed. Open your thumb away from both fingers between clicks. This setting is saved independently of curl sensitivity, aim and thumb–middle movement.

**Tongue out → B (Recall)** is optional in all four modes. With the camera running and Handlab disarmed, click **Set up B**. If already armed, **Disarm & set up B** stops game input first. Face the camera and follow the three prompts for about two seconds each. Close your lips, open your mouth with your tongue inside, then stick your tongue out over your lower lip. Close your lips again to get ready. Test the B indicator in preview before arming. Each deliberate extension gives one B tap. Close your lips between taps and after losing tracking. The detection count includes preview gestures. The B press count records events posted by Handlab while live and cannot confirm that League accepted them. Both counts reset on quit. Neither hand needs to be visible once Touchscreen is calibrated. Use **Turn B off** to stop mouth tracking or start over.

The face model locates the mouth. Handlab compares local colour and brightness near the lower lip with the three poses. Lighting, shadows, posture and speech can cause missed or accidental gestures. Use even light, keep the camera distance steady and retest after changing position. Calibration samples stay in memory and are discarded when you stop the camera, turn B off or quit. You can still use the physical B key.

**Mouse mode** runs a dedicated one-hand tracker. Show just your casting hand, left or right. Handlab ignores the hand label and maps thumb through pinky to Q, W, E, R and D. Use your physical mouse to aim and click, and the keyboard for F. Laser and Fingertip still track two hands.

1. Stop the playground camera, start the helper camera and allow Camera access. Point at center with thumb apart to calibrate Laser. Fingertip starts with a default center. To change it, click **Recenter** and hold your right index finger in a comfortable neutral position with your thumb apart until the ring fills. That position now maps to screen center. Switching modes or restarting the camera resets the center. Preview the input indicators before arming.
2. Select **Allow Accessibility**. In System Settings → Privacy & Security → Accessibility, enable only Handlab Practice for this test. This is a broad macOS permission. Remove it after testing if desired.
3. Enter a solo Practice Tool match using point-and-click controls. Prefer borderless mode. Switch back to Handlab, click **Arm for practice**, then return to that match whenever you’re ready. Open your fingers first. The helper checks for the focused match application but cannot tell Practice Tool from another game or detect chat.
4. Each hand works independently. You can arm with just your left hand visible before calibrating Laser. With no right-hand aim, QWER and D use the current cursor position. Choose **Mouse** to use one casting hand with a physical mouse. In Laser and Fingertip modes, aim with your right index. Touch right thumb to middle for right-click (move/attack) or thumb to index for left-click (select/confirm). Hold the contact to hold that button. Fold your left thumb across your palm for Q. Curl your left index for W, middle for E, ring for R and pinky for D. Curl your right pinky for F. To use Flash and Ignite, assign them to D and F in League. Open each finger after a pause before using it again. Your League cast settings determine whether you need to confirm a cast. No repeated clicks, combined actions, game-state reading or automatic target selection.
5. **Command + Option + K** disarms. The helper stays armed until you use that shortcut, click **Disarm** or quit. Losing one hand releases its own inputs. Losing all enabled tracking, switching away, stopping the camera or losing permission releases all held inputs and pauses output. The helper resumes automatically once the same match is focused with valid tracking and permission. A new match requires disarming and arming again. Disarm before typing or opening menus.

Handlab is an independent experiment and is unaffiliated with Riot Games. League may ignore synthetic events. Riot has not approved this specific helper. Review [Riot's third-party application rules](https://support-leagueoflegends.riotgames.com/hc/en-us/articles/225266848-Third-Party-Applications) before use.

### Checking match detection

Run `npm run practice:test` to test macOS match window selection. League can place the full-screen surface on layer 1000 alongside thin layer 0 decorations. Handlab accepts large on-screen windows on either layer belonging to the League game process, and sends input only while the game has focus. The helper displays a cursor event count for the latest arming attempt. A nonzero count indicates that the helper posted movement to macOS. It does not confirm that League used the events.
