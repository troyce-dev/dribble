# CourtVision — AI Basketball Trainer

Point your iPhone or iPad camera at yourself (and the hoop) and on-device computer vision turns your
real dribbles, moves and shots into interactive drills and live stats. It's an installable web app
(PWA) that runs in Safari, so there's nothing to download from the App Store. In Safari tap
**Share › Add to Home Screen** to install it.

All vision runs **on the device** with MediaPipe (BlazePose for the body, EfficientDet for the ball).
No video leaves the phone, and stats are stored only in the browser.

## Modes

| Mode | Camera & setup | What the AI does |
|---|---|---|
| **Ball Handling: AR Targets** | Front camera, device propped on the floor, 6–9 ft away | Targets appear around your body on your off-hand side. You keep dribbling and tag them with the other hand. The app counts dribbles (from the ball, or from the hand's pumping motion when the ball is blurred) and tracks **eyes up %** from head tilt. Targets freeze if you stop dribbling. Hands switch at halftime. Gold targets and combos give bonus points. |
| **Agility & Conditioning** | Front camera, full body in view | **Lateral Shuffle** (virtual cones), **Reaction Touch** (markers high, low and jump), and **Star Drill** (left, right, sprint up, jump cues, with a scale-based forward/back check). Tracks rep times and **vertical jump in inches**, calibrated from your height. |
| **Shooting & Shot Science** | Rear camera on a tripod about 5 ft high, framing the hoop and the shooter | Tap the rim, then the floor below it. From then on it detects makes and misses automatically, using the rim-plane crossing plus net motion. It maps your spot on the floor to build a **live shot chart** and reconstructs the 3‑D flight to call out **release angle, release speed, arc, entry angle and vertical jump**. It also cuts every shot into an automatic **highlight reel**, which you can export as a video. Manual Make, Miss and Flip-last buttons let you correct any call. |
| **Pro Workouts** | Per workout | You watch an animated demonstration with coaching cues and an optional coach voice, then perform the move. A picture-in-picture demo stays on screen while you work. When you finish you get a **letter grade** with a per-criterion breakdown and specific feedback. Workouts: Power Pound, Low Crossover, Defensive Slides, Form Shooting (set-point elbow, extension, follow-through hold, leg drive) and Power Jumps. |

**Progression** comes from XP and levels, day streaks, a daily challenge (+150 XP), 12 badges, personal bests and session history.

**Demo Mode.** Every drill can run without a camera, using a simulated athlete. It's handy for trying the app, or for coaches showing it to a team.

## Games, players & competition

- **⭐ Skill Challenge** — inside-out, crossover, between the legs, behind the back and figure eights, back to back. Each move shows three numbered open green squares around your body; take the ball through 1, 2, 3 in order. 10 points a square, +20 for a clean rep. A short demo plays before each move, and any move can be practiced on its own.
  - Squares are defined in 3-D body space (`src/pro/moves.ts`) and turn with you, so inside-out works from a sideways angle.
  - Each square is as big as its neighbours allow, and touching it with a good part of the ball counts. The tracker also checks inside each square for the ball's colour.
  - If the ball blurs out or goes behind you, square 2 is credited when it reappears in square 3 within 0.7 s. Between the legs also needs split feet.
  - On screen: a bold outline on the ball, a coach doing the move beside you, reps against a goal (set by age, difficulty and time), and live speed. Results give stars, speed, accuracy and consistency, and each move has a leaderboard for the players on the device.
- **🎮 Dribble Rush (endless arcade)** — keep dribbling and smash the buttons that pop up around you. Every 5 hits you level up and buttons appear faster and smaller (3.0 s → 0.65 s). No clock: miss one button and it's game over. The game tells you the level you reached and your record to beat.
- **🧒 Kid Mode** — pick an age when you add a player. All the age settings are in `src/core/kids.ts`.
  - *Ages 5–7*: Rookie, bigger rings, more time between them, 3 lives in Dribble Rush, a three-move Skill Challenge (simple dribble, crossover, inside-out), either hand in the race, no "eyes up" penalty, 8 ft hoop, instructions read aloud.
  - *Age 8*: every skill and game the 9–12 group gets, with gentler timing, bigger rings and an 8 ft hoop.
  - *Ages 9–12*: Rookie, some extra time, 3 lives, all five moves.
- **Your times:** pick a length for every skill, including each move of the Skill Challenge. Choices are remembered per player. *Skip intro* jumps past a demo; *Skip intros* in Settings turns them off.
- **Ball tracking:** `src/core/ball.ts` zooms in on the player, learns the ball's colour and follows it through motion blur.
  - Both get simpler screens, bigger buttons and daily goals sized for their age. When ages are mixed, the youngest player sets the format; each player keeps their own ring size and timing.
- **Hoop height** — 6 to 10 ft, in Settings. Shot angles and floor spots use it.
- **Floor Spot Race** — dribble side to side across the floor, stepping on point spots (10–50, gold 100). Each spot shows the hand you must be dribbling with (L/R), so you switch hands on the move. Finish fast for a time bonus.
- **Between-the-Legs Timer** — counts every between-the-legs and times the gap between each one (fastest, average, per minute).
- **Multiple players** — tap the avatar chip on Home to switch, add, edit or delete players. Each player keeps their own settings, history, XP, badges and bests. Old single-player data migrates automatically.
- **🏆 Compete tab**
  - *Head-to-Head*: two players side by side on one camera (landscape, ~10 ft back), each on half the screen. Race, Dribble Rush, AR Targets, Between-the-Legs, Shuffle or Reaction. The winner gets +100 XP.
  - *Pass & Play tournament*: 2–8 players take turns on any drill (shooting and graded pro workouts included) over 1–3 rounds, with live standings.
- **Built-in demos** — a drawn 3-D player demonstrates every dribble move, with slow motion, a side angle and either hand. No videos to find or link.

## How the shot science works

You make two taps: the rim centre, and the floor directly below it. The tripod height is known (Settings, 5 ft by default). From those, the app recovers the camera's horizon line and the hoop's depth (`src/analysis/court.ts`). That's enough to:

- map the shooter's feet to court feet, which gives the shot chart and distance;
- reconstruct the flight in 3‑D. Horizontal velocity in projectile motion is constant, so depth runs linearly from the shooter to the hoop. Each ball pixel then becomes a height, and a least-squares fit with gravity gives release velocity, angle, apex and entry angle.

The tracker (`src/analysis/shot.ts`) finds the true release as the moment the ball leaves the wrists. A make is judged from the rim-plane crossing; a net-motion spike confirms it when the ball is too small or hidden at the rim.

## Develop

```bash
npm install
npm run dev      # https needed for the camera on a phone — use a tunnel or deploy
npm test         # physics, shot tracking and workout-grading tests
npm run build    # outputs dist/
```

`npm run dev` and `npm run build` copy the MediaPipe WASM and download the two models into
`public/` on first run (`scripts/fetch-assets.mjs`).

**Deploy.** It's a static site. `netlify.toml` is included: connect the repo to Netlify and it builds and deploys. Any HTTPS host works, because the camera requires HTTPS.

## Tips for best tracking

- Use good lighting, with no other people moving in the background.
- Use a standard 10‑ft hoop with a net. A swishing net helps confirm makes.
- For handling drills, look at the screen during the countdown. That sets your "eyes up" baseline.
- For Form Shooting, stand side-on with your shooting arm toward the camera.
