// One kart race: owns the sim, the scene, the HUD, the sound, the extra input and its frame loop.
import type * as THREE from 'three';
import { createRaceAudio, type RaceAudio } from '../audio/engine';
import type { TierSettings } from '../core/quality';
import { disposeTree } from '../drag/scenery';
import { bindDriveInput, type DriveAction, type DriveRead } from '../input/drive';
import { ScriptedDriver } from './autopilot';
import { loadDriver } from './driver';
import { mountKartHud, type KartHud, type Side } from './hud';
type CupHooks = any;
import type { ItemKind } from './items';
import { isToyId, kartOrder, type DriverId, type RacerId } from './look';
import { KartScene, type CameraShot } from './scene';
import { bankAt, offsetPoint, surfaceY, useTrack, type KartTrackId } from './track';
import { BOOST_V, COUNTDOWN_S, KartSim, MAX_DT_S, VTOP, starsForPlace, type KartEvent, type KartState } from './sim';

export interface KartDeps {
  canvas: HTMLCanvasElement; uiRoot: HTMLElement; tier: TierSettings; volume: number;
  onFinish(stars: 1 | 2 | 3): void;     // called once per finished race, before the result shows
  onExit(): void;                       // home pressed
  /** Who the child drives as (default Raio); the rest of the family and the four toys are the rivals. */
  driver?: DriverId;
  /** The circuit (default the playroom). */
  track?: KartTrackId;
  /** This race is one of a cup: its end goes there instead of the result screen. */
  cup?: CupHooks;
  /** Big steering buttons on screen (touch screens); the lite tier always has them. */
  touch?: boolean;
  reducedMotion?: boolean;
  seed?: number;
  raf?: (cb: FrameRequestCallback) => number; caf?: (id: number) => void; now?: () => number;
  makeScene?: (canvas: HTMLCanvasElement, tier: TierSettings) => KartScene;  // for tests
  makeAudio?: (volume: number) => RaceAudio;
  bindInput?: (onAction: (a: DriveAction) => void) => RunInput;             // for tests
  /**
   * A real driver model for a racer, or null to keep the stand-in (default: public/assets/drivers/<id>.glb
   * when it is there). Tests pass their own.
   */
  loadDriver?: (id: DriverId) => Promise<THREE.Object3D | null>;
}
type RunInput = { poll(): DriveRead; release(): void; dispose(): void; padConnected?(): boolean };

/** On the desk the kart goes by itself when no pedal was touched for this long: a child who only steers never stands still. */
const AUTO_GO_S = 1.2;
const FAST_DISPLAY_DT_S = 1 / 45;
const SHOT_DT_S = 1 / 60;
/** Behind the result the race goes on (the rivals finish, the karts roll to a stop) this long at most. */
const AFTER_S = 12;
const THUD_GAP_S = 0.25;
/** After the line: the cheer and the finish camera for a moment, then the result. */
const RESULT_DELAY_S = 1.4;

/** Racers whose model file is not there: asked once per page, not every race. */
const missingModels = new Set<DriverId>();
async function defaultDriver(id: DriverId, top: boolean): Promise<THREE.Object3D | null> {
  if (missingModels.has(id)) return null;
  const d = await loadDriver(id, { top });
  if (d.userData.standIn) {
    missingModels.add(id);
    disposeTree(d);
    return null;
  }
  return d;
}

/** The little engine's revs (0..1) for a speed: no gearbox, one long rising buzz. */
export function kartRevs(speed: number, throttle: number): number {
  const v = Math.max(0, Number.isFinite(speed) ? speed : 0);
  const t = Math.max(0, Math.min(1, Number.isFinite(throttle) ? throttle : 0));
  return Math.min(1, 0.22 + 0.68 * Math.min(1, v / (VTOP + BOOST_V * 0.5)) + 0.1 * t);
}

export class KartRun {
  private sim: KartSim;
  private readonly scene: KartScene;
  private readonly hud: KartHud;
  private readonly audio: RaceAudio;
  private readonly input: RunInput;
  private readonly assist: boolean;
  private readonly racers: readonly RacerId[];
  private readonly raf: (cb: FrameRequestCallback) => number;
  private readonly caf: (id: number) => void;
  private readonly touch: Record<Side, boolean> = { left: false, right: false };
  private touched = false;        // a steering button was used: the kart goes by itself
  private noPedalT = AUTO_GO_S;   // since a pedal was last used
  private itemHeld = false;       // the item key/pad button, for its rising edge
  private keyDown = false;        // any driving key or stick, for its rising edge
  private lastAlarm = -9;
  private frameId: number | null = null;
  private last: number | null = null;
  private started = false;
  private paused = false;
  private finished = false;
  private disposed = false;
  private settled = false;
  private afterT = 0;
  private cheer = 0;
  private frameCount = 0;
  private pendingDt = 0;
  private lastPlace = 0;
  private lastThud = -9;
  private lastPaper = -9;
  private raceCount = 0;
  private pendingResult: { stars: 1 | 2 | 3; won: boolean } | null = null;
  /** The racers' head pictures as they were taken, by kart. */
  readonly faces: Array<string | null> = [];
  /** Settles once every driver model has arrived (or stayed a stand-in). */
  driversReady: Promise<void> = Promise.resolve();

  constructor(private readonly deps: KartDeps) {
    useTrack(deps.track ?? 'room');   // before anything is built from it
    this.assist = deps.tier.tier === 'lite';
    this.racers = kartOrder(deps.driver);
    this.raf = deps.raf ?? ((cb) => requestAnimationFrame(cb));
    this.caf = deps.caf ?? ((id) => cancelAnimationFrame(id));
    this.sim = this.makeSim();
    this.scene = deps.makeScene
      ? deps.makeScene(deps.canvas, deps.tier)
      : new KartScene(deps.canvas, deps.tier, undefined, { reducedMotion: deps.reducedMotion ?? false, racers: this.racers });
    this.audio = deps.makeAudio
      ? deps.makeAudio(deps.volume)
      : createRaceAudio(deps.volume, undefined, { engine: { character: 'kart', turbo: false }, lite: this.assist });
    this.hud = mountKartHud(deps.uiRoot, {
      touch: deps.touch ?? this.assist,
      racers: this.racers,
      onHold: (side, held) => {
        this.touch[side] = held;
        if (held) { this.touched = true; this.wakeAudio(); this.sim.press(); }
      },
      onItem: () => { this.wakeAudio(); if (!this.finished) { this.sim.press(); this.sim.useItem(); } },
      onRetry: () => this.retry(),
      onHome: () => deps.onExit(),
    });
    const onAction = (a: DriveAction): void => this.onAction(a);
    this.input = deps.bindInput ? deps.bindInput(onAction) : bindDriveInput(window, onAction);
    this.hud.update(this.sim.state);
    this.scene.reset();
    this.draw(0, false);
    this.loadDrivers();
  }

  get state(): KartState { return this.sim.state; }

  private makeSim(): KartSim {
    const seed = (this.deps.seed ?? 7) + this.raceCount++ * 101;
    return new KartSim({ assist: this.assist, seed });
  }

  /** Real driver models, where their files are there, replace the stand-ins as they arrive; the toys are there already. */
  private loadDrivers(): void {
    const load = this.deps.loadDriver ?? ((id: DriverId) => defaultDriver(id, this.deps.tier.tier === 'top'));
    const shoot = (i: number): void => {
      const face = this.scene.headIcon(i);
      if (face) { this.hud.setFace(i, face); this.faces[i] = face; }
    };
    this.driversReady = Promise.all(this.racers.map((id, i) => isToyId(id)
      ? Promise.resolve().then(() => { if (!this.disposed) shoot(i); }).catch(() => { /* its marker stays */ })
      : load(id).then((model) => {
        if (!model) return;
        if (this.disposed) { disposeTree(model); return; }
        this.scene.setDriver(i, model);
        shoot(i);
        if (this.paused || this.frameId === null) this.draw(0);
      }).catch(() => { /* the stand-in stays */ }))).then(() => undefined);
  }

  /** Call from inside the tap that starts the race: the sound can only begin in a user gesture. */
  start(): void {
    if (this.disposed) return;
    this.started = true;
    this.audio.start();
    this.schedule();
  }

  pause(): void {
    if (this.disposed || this.paused) return;
    this.paused = true;
    this.cancelFrame();
    this.letGo();
    this.audio.suspend();
  }

  resume(): void {
    if (this.disposed || !this.paused) return;
    this.paused = false;
    if (!this.started) return;
    this.last = null;
    this.audio.resume();
    this.schedule();
  }

  /** New race, same scene and karts. */
  restart(): void {
    if (this.disposed) return;
    this.sim = this.makeSim();
    this.finished = false;
    this.settled = false;
    this.afterT = 0;
    this.cheer = 0;
    this.pendingResult = null;
    this.lastPlace = 0;
    this.lastAlarm = -9;
    this.lastPaper = -9;
    this.touched = false;
    this.noPedalT = AUTO_GO_S;
    this.last = null;
    this.letGo();
    this.hud.hideResult();
    this.hud.update(this.sim.state);
    this.scene.setShot('race');
    this.scene.setLineup(false);
    this.scene.reset();
    this.draw(0);
    if (this.started && !this.paused) this.schedule();
  }

  resize(w: number, h: number): void {
    if (this.disposed) return;
    this.scene.resize(w, h);
    if (this.paused || this.frameId === null) this.draw(0);
  }

  /**
   * Screenshot helper: drives `seconds` of race time after the green with the scripted driver (digital
   * steering on lite, drifting the hairpins, using each item a second after it lands), draws and pauses.
   * 0 = the grid before the lights. `to`: only until that many metres have been driven; `cut`: by the shortcut.
   */
  fastForward(seconds: number, use?: ItemKind, opts: { to?: number; cut?: boolean } = {}): void {
    if (this.disposed) return;
    const s = this.sim.state;
    const driver = new ScriptedDriver({ digital: this.assist, drift: true, cut: opts.cut ?? false });
    const until = seconds !== 0 ? Math.max(0, COUNTDOWN_S + seconds) : 0;   // negative: before the green (the fly-by)
    let heldFor = 0;
    for (let i = 0; i < 200_000 && s.t < until && !s.allFinished; i++) {
      const me = this.sim.player;
      if (opts.to !== undefined && me.progress >= opts.to) break;
      this.sim.setInput(driver.drive(me, s.t - COUNTDOWN_S));
      heldFor = me.item && me.rollT <= 0 ? heldFor + SHOT_DT_S : 0;
      if (heldFor > 1) { this.sim.useItem(); heldFor = 0; }
      const events = this.sim.step(SHOT_DT_S);
      this.effects(events, false);
      if (s.phase === 'finished') this.cheer = Math.min(1, this.cheer + SHOT_DT_S * 2);
      this.draw(SHOT_DT_S, false);
    }
    if (use && !s.allFinished && s.phase === 'running') {
      // the shot of an item in use: put it in hand, use it, and let it play out a moment
      const me = this.sim.player;
      me.item = use;
      me.rollT = 0;
      this.sim.useItem();
      for (let i = 0, n = use === 'soap' || use === 'jack' ? 7 : use === 'balloon' ? 40 : use === 'mouse' ? 6 : 24; i < n; i++) {
        this.sim.setInput(driver.drive(me, s.t - COUNTDOWN_S));
        this.effects(this.sim.step(SHOT_DT_S), false);
        this.draw(SHOT_DT_S, false);
      }
    }
    this.hud.update(s);
    this.draw(0);   // the first frame also builds the reflections...
    this.draw(0);   // ...so the second one is the picture
    this.pause();
  }

  /**
   * Screenshot helper: puts the player in a moment that is hard to meet by chance, and draws it. `air`: mid
   * trick over the bridge (`kind` which one); `draft`: in a slipstream; `threat`: a rival's mouse close
   * behind; `popup`: thrown up by a jack-in-the-box
   * (`jack`: the box still waiting ahead).
   */
  stage(what: 'air' | 'draft' | 'threat' | 'popup' | 'jack', kind: 0 | 1 | 2 = 0): void {
    if (this.disposed) return;
    const s = this.sim.state, me = this.sim.player;
    const pilot = new ScriptedDriver({ digital: this.assist, drift: false });
    const go = (done: () => boolean, max = 60 * 60): void => {
      for (let i = 0; i < max && !done() && !me.finished; i++) {
        this.sim.setInput(pilot.drive(me, s.t - COUNTDOWN_S));
        if (what === 'air' && me.air) this.sim.press();
        this.effects(this.sim.step(SHOT_DT_S), false);
        if (what === 'air' && me.trick > 0) me.trickKind = kind;
        this.draw(SHOT_DT_S, false);
      }
    };
    if (what === 'air') go(() => me.trick > 0.42);
    else if (what === 'draft') go(() => me.draftT > 0.6 && Math.abs(bankAt(me.trackS)) < 0.01 && Math.abs(me.steer) < 0.2 && !me.air);
    else {
      if (what === 'threat') {
        const m = s.mice[0]!;
        Object.assign(m, { active: true, owner: 1, target: 0, dir: 1, t: 0, s: me.trackS - 14, lateral: me.lateral + 1.5 });
        go(() => s.threat.near > 0.86, 40);
      } else {
        // on a flat piece of road with nobody else about to drive into it
        go(() => Math.abs(bankAt(me.trackS)) < 0.01 && !me.air && s.karts.every((k) => k === me || k.progress < me.progress - 1 || k.progress > me.progress + 16), 60 * 30);
        const at = me.trackS + 7, lat = me.lateral + (what === 'jack' ? 2.2 : 0), p = offsetPoint(at, lat);
        Object.assign(s.jacks[0]!, { active: true, owner: 1, t: 2, popT: 0, s: at, lateral: lat, x: p.x, z: p.z, y: surfaceY(at, lat) });
        me.safeT = 0;
        go(() => what === 'jack' || s.jacks[0]!.popT > 0.2, 90);
      }
    }
    this.hud.update(s);
    this.draw(0);
    this.draw(0);
  }

  /** Screenshot helper: a set camera (the close-up of a kart, the line-up of all eight, a kart from behind or in front). */
  setShot(shot: CameraShot, focus = 0): void {
    if (this.disposed) return;
    this.scene.setLineup(shot === 'lineup');
    this.scene.setShot(shot, focus);
    this.draw(0);
    this.draw(0);
  }

  /** Screenshot helper: the result screen with a given number of stars. */
  showResult(stars: 1 | 2 | 3): void {
    if (this.disposed) return;
    this.finished = true;
    this.pendingResult = null;
    this.hud.showResult(stars, stars === 3);
  }

  /** Screenshot helper: the race's end as the cup sees it. */
  endForCup(): void {
    if (this.disposed) return;
    this.finished = true;
    this.pendingResult = null;
    this.hud.hideRace();
    this.deps.cup?.done(this.sim.state.order.slice());
  }

  /** What the renderer holds on the GPU (the memory checks; after dispose() too). */
  memory(): { geometries: number; textures: number } { return this.scene.memory(); }

  /** The playroom's draw calls on this renderer (for the budget check). */
  environmentDrawCalls(): number {
    return this.disposed ? 0 : this.scene.environmentDrawCalls();
  }

  /** The whole last frame's draw calls. */
  frameDrawCalls(): number {
    return this.disposed ? 0 : this.scene.frameDrawCalls();
  }

  /** ...and its triangles. */
  frameTriangles(): number {
    return this.disposed ? 0 : this.scene.frameTriangles();
  }

  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    this.cancelFrame();
    this.input.dispose();
    this.audio.stop();
    this.hud.dispose();
    this.scene.dispose();
  }

  private letGo(): void {
    this.hud.releaseAll();
    this.touch.left = this.touch.right = false;
    this.itemHeld = false;
    this.input.release();
    this.sim.setInput({ steer: 0, throttle: 0, brake: 0 });
  }

  private retry(): void {
    if (this.disposed) return;
    if (!this.paused) {
      this.audio.start();
      this.audio.resume();
    }
    this.restart();
  }

  private wakeAudio(): void {
    if (this.disposed || this.paused) return;
    this.audio.resume();
  }

  private onAction(a: DriveAction): void {
    if (this.disposed || this.paused) return;
    if (a === 'home') this.deps.onExit();
    else if (this.deps.cup) { if (this.finished) this.deps.cup.confirm(); }
    else if (this.finished) this.retry();
  }

  private schedule(): void {
    if (this.frameId !== null || this.disposed || this.paused) return;
    this.frameId = this.raf((t) => this.frame(t));
  }

  private cancelFrame(): void {
    if (this.frameId === null) return;
    this.caf(this.frameId);
    this.frameId = null;
  }

  /** Sounds and camera jolts for what happened (sound only while racing). */
  private effects(events: readonly KartEvent[], sound: boolean): void {
    const s = this.sim.state;
    const me = s.karts[0]!;
    const a = sound ? this.audio : null;
    for (const e of events) {
      switch (e.type) {
        case 'light': a?.beep('light'); break;
        case 'go': a?.beep('go'); break;
        case 'lap': if (e.car === 0 && e.lap < 3) a?.beep('star'); break;
        case 'place':
          if (!this.finished && this.lastPlace && e.place < this.lastPlace) a?.beep('perfect');
          if (e.place === 1 && this.lastPlace > 1 && s.t - this.lastPaper > 6) { this.lastPaper = s.t; this.scene.confetti(0, 34); }
          this.lastPlace = e.place;
          break;
        case 'box': {
          const k = s.karts[e.car]!;
          this.scene.burst(k.x, k.y + 1.2, k.z, e.car === 0 ? 14 : 6, 1.6, 1.2, 0.3);
          if (e.car === 0) a?.blip?.();
          break;
        }
        case 'use': {
          // whoever uses it, it shows: bubbles behind for the soap, a flash ahead for the ball, blue for the shield
          const k = s.karts[e.car]!, d = e.item === 'soap' ? -1.4 : e.item === 'ball' ? 2 : 0;
          const c = e.item === 'ball' ? [1.6, 1.3, 0.2] as const : [0.7, 1.3, 1.7] as const;
          if (e.item !== 'turbo') this.scene.burst(k.x + Math.sin(k.heading) * d, k.y + 0.9, k.z + Math.cos(k.heading) * d, 12, c[0], c[1], c[2]);
          if (e.car !== 0) break;
          if (e.item === 'turbo') { a?.whoosh?.(); this.scene.shake(0.35); }
          else if (e.item === 'ball' || e.item === 'balloon') a?.boing?.();
          else if (e.item === 'mouse') a?.squeak?.();
          else a?.blip?.();
          break;
        }
        case 'miniboost': case 'pad': if (e.car === 0) a?.whoosh?.(); break;
        case 'land': if (e.car === 0 && e.power > 0.25) { this.scene.shake(Math.min(0.6, e.power)); this.thud(a, e.power, s.t); } break;
        case 'start':
          this.scene.burst(s.karts[e.car]!.x, s.karts[e.car]!.y + 0.6, s.karts[e.car]!.z, e.level === 2 ? 16 : 7, 1.6, 1, 0.3);
          if (e.car === 0) { a?.whoosh?.(); if (e.level === 2) { a?.beep('star'); this.scene.shake(0.3); } }
          break;
        case 'trick': if (e.car === 0) a?.boing?.(); break;
        case 'trickland': {
          const k = s.karts[e.car]!;
          this.scene.burst(k.x, k.y + 0.4, k.z, e.car === 0 ? 16 : 6, 0.5, 1.4, 1.5);
          this.scene.react(e.car, 'cheer');
          if (e.car === 0) { a?.whoosh?.(); a?.beep('perfect'); }
          break;
        }
        case 'slipstream': if (e.car === 0) a?.whoosh?.(); break;
        case 'lead': this.scene.react(e.car, 'cheer'); break;
        case 'finish': if (e.car === 0) this.scene.confetti(0, 60); break;
        case 'fizzle': this.scene.burst(e.x, e.y, e.z, 10, 1.2, 0.9, 1.5); break;
        case 'popup': {
          const k = s.karts[e.car]!;
          this.scene.burst(k.x, k.y + 0.8, k.z, 12, 1.5, 0.9, 0.4);
          this.scene.react(e.car, 'startle');
          if (e.car === 0) { this.scene.shake(0.4); a?.boing?.(); }
          break;
        }
        case 'spin': {
          const k = s.karts[e.car]!;
          this.scene.react(e.car, 'startle');
          this.scene.burst(k.x, k.y + 1, k.z, 10, 1.4, 1.4, 1.6);
          if (e.car === 0) { this.scene.shake(0.6); this.thud(a, 0.6, s.t); a?.boing?.(); }
          break;
        }
        case 'pop': {
          const k = s.karts[e.car]!;
          this.scene.burst(k.x, k.y + 1, k.z, 12, 0.8, 1.3, 1.8);
          if (e.car === 0) a?.boing?.();
          break;
        }
        case 'rail': if (e.car === 0) { this.scene.shake(Math.min(0.3, e.power)); this.thud(a, Math.min(0.5, e.power), s.t); } break;
        case 'bump': if (e.car === 0 || e.other === 0) this.thud(a, 0.3, s.t); break;
        case 'reset': if (e.car === 0) this.scene.burst(me.x, me.y + 1, me.z, 12, 1.6, 1.6, 1.6); break;
        default: break;
      }
    }
  }

  private thud(a: RaceAudio | null, power: number, t: number): void {
    if (!a || t - this.lastThud < THUD_GAP_S) return;
    this.lastThud = t;
    a.thud?.(power);
  }

  private frame(stamp: number): void {
    this.frameId = null;
    if (this.disposed || this.paused) return;
    const now = this.deps.now ? this.deps.now() : stamp;
    const raw = this.last === null ? 0 : (now - this.last) / 1000;
    const dt = Math.min(Math.max(raw, 0), MAX_DT_S);
    this.last = now;

    const pad = this.input.poll();
    if (this.disposed || this.paused) return;
    if (this.settled) {
      if (this.input.padConnected?.()) this.schedule();
      return;
    }
    const touchSteer = (this.touch.left ? 1 : 0) - (this.touch.right ? 1 : 0);
    // a desk player may drive the pedals; hands off them (or with touch buttons only) the kart goes by itself
    this.noPedalT = pad.pedals ? 0 : this.noPedalT + dt;
    const autoGo = !pad.pedals && (this.touched || this.noPedalT >= AUTO_GO_S);
    this.sim.setInput({
      steer: Math.max(-1, Math.min(1, touchSteer + pad.steer)),
      throttle: autoGo ? 1 : pad.throttle,
      brake: pad.brake,
    });
    // a new press of any driving key or of the stick: the start boost, the tricks
    const key = Math.abs(pad.steer) > 0.4 || (pad.pedals && pad.throttle > 0.4);
    if (key && !this.keyDown) this.sim.press();
    this.keyDown = key;
    const itemKey = pad.nitro || pad.handbrake;
    if (itemKey && !this.itemHeld && !this.finished) { this.sim.press(); this.sim.useItem(); }
    this.itemHeld = itemKey;

    const events = this.sim.step(dt);
    const s = this.sim.state;
    this.effects(events, true);

    // something heading for the player: a call, quicker as it gets near
    const th = s.threat;
    if (th.kind && !this.finished && s.t - this.lastAlarm > 0.62 - 0.4 * th.near) { this.lastAlarm = s.t; this.audio.alarm?.(th.near); }
    this.hud.update(s);
    if (s.phase === 'finished' && !this.finished) this.finish();
    const me = this.sim.player;
    if (!this.finished) {
      this.audio.update(me.revT > 0 ? 0.75 : kartRevs(me.speed, me.throttle),   // (a press on the grid revs the engine)
        1, me.boostT > 0, me.throttle, me.speed / (VTOP + BOOST_V));
      this.audio.squeal?.(me.drifting ? 0.25 + 0.15 * me.driftLevel : me.scraping ? 0.3 : 0);
    } else {
      this.afterT += dt;
      this.cheer = Math.min(1, this.cheer + dt * 2);
      if (this.pendingResult && this.afterT >= RESULT_DELAY_S) {
        const { stars, won } = this.pendingResult;
        this.pendingResult = null;
        if (this.deps.cup) { this.hud.hideRace(); this.deps.cup.done(s.order.slice()); }
        else this.hud.showResult(stars, won);
      }
    }

    this.frameCount++;
    this.pendingDt += dt;
    const skip = this.deps.tier.tier === 'lite' && raw > 0 && raw < FAST_DISPLAY_DT_S && this.frameCount % 2 === 1;
    if (!skip) this.draw(this.pendingDt);
    // behind the result: once every kart is home (or a while has passed), stop drawing
    if (this.finished && !this.pendingResult && (s.allFinished && s.karts.every((c) => c.speed < 0.5) || this.afterT > AFTER_S)) {
      if (skip) this.draw(this.pendingDt);
      this.settled = true;
      if (!this.input.padConnected?.()) return;
    }
    this.schedule();
  }

  private draw(dt: number, render = true): void {
    this.pendingDt = 0;
    this.scene.update(this.sim.state, dt, this.cheer);
    if (render) this.scene.render();
  }

  private finish(): void {
    this.finished = true;
    const place = this.sim.player.place;
    const stars = starsForPlace(place);
    this.deps.onFinish(stars);
    this.audio.update(0.22, 1, false, 0, 0);   // off the throttle: back to idle
    this.audio.squeal?.(0);
    this.letGo();
    this.audio.beep('star');
    this.scene.setShot('finish');
    this.pendingResult = { stars, won: place === 1 };
  }
}
