// "listening": someone else in the meeting is talking (automatic while c.hear > .06, held .8 s by the rig).
// Active, respectful listening: leans in a touch with the head cocked, eyes on the viewer, brows lifted, mouth closed in a
// soft smile. Small nods loosely follow the peaks of what is heard; now and then an "mm-hm" (two quick little nods, a
// pressed-lip smile, smiling eyes). The radio-dial ears light a VU ring with the incoming level and signal arcs roll in
// towards both ears from the sides of the screen.
// Continuity: every procedural offset is a smooth bump evaluated from timestamps kept in c.mem (starts and ends at 0),
// wave phases are integrated in update, and all drawing is scaled by w plus a level envelope that has its own spring.
(function () {
  const TAU = Math.PI * 2;
  const bump = (u) => (u <= 0 || u >= 1 ? 0 : Math.sin(Math.PI * u) * Math.sin(Math.PI * u)); // 0 -> 1 -> 0, C1
  const nodShape = (u) => (u <= 0 || u >= 1 ? 0 : Math.sin(Math.PI * u) * Math.pow(1 - u, 0.6) * 1.35); // quick dip, slower return
  const NWAVE = 4;

  CradleFace.defineState("listening", {
    fade: 5,
    pose: {
      headX: -0.06, headY: 0.16, tilt: 0.085, turn: 0.06,
      browL: 0.3, browR: 0.22, browTiltL: 0.08, browTiltR: 0.08,
      lidL: 1.04, lidR: 1.04, squintL: 0.12, squintR: 0.12,
      pupilX: -0.06, pupilY: -0.04, pupilSize: 1.14, glance: 0.18,
      smile: 0.38, mouthOpen: 0, mouthWidth: 0.92, jaw: 0, cheek: 0.22, glow: 0.3,
    },
    stiffness: { headY: 7 },

    update(c) {
      const m = c.mem, t = c.t, dt = c.dt, active = c.state === "listening";
      if (m.init === undefined) { m.init = 1; m.nodAt = -9; m.nodA = 0; m.mmAt = -99; m.perkAt = -9; m.slow = 0; m.prev = 0; m.ph = 0;
        m.lvl = 0; m.nextMm = 3.5 + c.rnd() * 3; m.quietFor = 0; m.was = false; m.lastNod = -9; }
      // entry: perk up once each time we become the active state
      if (active && !m.was) { m.perkAt = t; m.nextMm = t + 3 + c.rnd() * 3; m.lastNod = t + 0.2; }
      m.was = active;
      const h = c.heard;
      // the level the art follows: its own spring, so overlays never jump
      m.lvl += (Math.max(h, active ? 0.12 : 0) - m.lvl) * (1 - Math.exp(-dt * (h > m.lvl ? 10 : 3)));
      // wave phase: always advancing, faster with louder audio
      // each arc remembers the level when it was launched (at the far end, where it is invisible), so the train of
      // arcs reads as an echo of the speech rhythm rather than a uniform loop
      if (!m.amp) m.amp = new Float32Array(NWAVE).fill(0.3);
      const ph0 = m.ph; m.ph += dt * (0.45 + 1.1 * m.lvl);
      for (let i = 0; i < NWAVE; i++) if (Math.floor(ph0 + i / NWAVE) !== Math.floor(m.ph + i / NWAVE)) m.amp[i] = Math.min(1, h * 1.6);
      // nods: on a peak of what's heard (rising above its slow average), not too often
      m.slow += (h - m.slow) * (1 - Math.exp(-dt * 0.9));
      const rising = h > m.prev + 0.004; m.prev = h;
      const sinceNod = t - m.lastNod, mmBusy = t - m.mmAt < 1.1;
      if (active && !mmBusy && sinceNod > 1.25 && rising && h > 0.1 && h > m.slow * 1.22 + 0.03 && c.rnd() < 0.55) {
        m.nodAt = t; m.lastNod = t; m.nodA = 0.22 + 0.2 * Math.min(1, h * 1.6) + 0.08 * c.rnd(); m.nodD = 0.5 + 0.12 * c.rnd();
      } else if (active && !mmBusy && sinceNod > 3.2 + c.rnd() * 6) { // a slow small nod when the speech is even
        m.nodAt = t; m.lastNod = t; m.nodA = 0.16; m.nodD = 0.75;
      }
      // mm-hm: in a dip of the speech (or on a timer), two little nods with a pressed-lip smile
      m.quietFor = h < m.slow * 0.7 ? m.quietFor + dt : 0;
      if (active && t > m.nextMm && (m.quietFor > 0.12 || t > m.nextMm + 3) && t - m.nodAt > 0.6 && c.since > 2) {
        m.mmAt = t; m.lastNod = t + 0.6; m.nextMm = t + 5.5 + c.rnd() * 6;
      }
      const un = (t - m.nodAt) / (m.nodD || 0.55), nod = m.nodA * nodShape(un);
      const um = (t - m.mmAt) / 1.05, mm = bump(um);
      const mmNod = 0.22 * (nodShape((t - m.mmAt) / 0.42) + 0.8 * nodShape((t - m.mmAt - 0.36) / 0.45));
      const perk = bump((t - m.perkAt) / 0.9), perkLead = bump((t - m.perkAt) / 0.5);
      // gentle hold life: slow breathing-like lean drift, a tiny tilt sway, brows answering the level
      const drift = 0.05 * Math.sin(t * 0.37) + 0.03 * Math.sin(t * 0.83 + 1.3);
      return {
        headY: nod + mmNod - 0.22 * perkLead + drift,
        headX: 0.04 * Math.sin(t * 0.29 + 0.4),
        tilt: 0.025 * Math.sin(t * 0.47) + 0.03 * mm + 0.02 * perk,
        browL: 0.22 * perk + 0.12 * m.lvl + 0.1 * nod + 0.08 * mm,
        browR: 0.18 * perk + 0.1 * m.lvl + 0.1 * nod + 0.08 * mm,
        lidL: 0.08 * perk, lidR: 0.08 * perk,
        smile: 0.22 * mm + 0.05 * nod,
        mouthWidth: -0.12 * mm, mouthShift: 0.06 * mm,
        squintL: 0.4 * mm + 0.15 * nod, squintR: 0.4 * mm + 0.15 * nod,
        cheek: 0.25 * mm,
        pupilY: 0.08 * nod,
        glow: 0.12 * m.lvl,
      };
    },

    // signal arcs rolling in towards both ears (screen space, behind the body and head)
    backdrop(g, w, c) {
      const S = c.style, m = c.mem, hd = c.head, lv = m.lvl || 0, a0 = w * (0.35 + 0.65 * Math.min(1, lv * 1.8));
      if (a0 < 0.01) return;
      const cr = Math.cos(hd.rot), sr = Math.sin(hd.rot);
      for (const s of [-1, 1]) {
        const ex = hd.x + cr * s * 172 - sr * 8, ey = hd.y + sr * s * 172 + cr * 8;
        g.save(); g.translate(ex, ey); g.rotate(hd.rot);
        for (let i = 0; i < NWAVE; i++) {
          const f = ((m.ph || 0) + i / NWAVE) % 1, u = 1 - f;           // u: 1 far out -> 0 at the ear
          const r = 70 + u * 190 * (0.75 + 0.25 * w);
          const fade = S.smooth(u / 0.18) * S.smooth((1 - u) / 0.3);
          const am = m.amp ? 0.35 + 0.65 * m.amp[i] : 0.7, al = a0 * fade * (0.45 + 0.55 * am); if (al < 0.01) continue;
          const span = 0.42 + 0.18 * (1 - u), mid = s < 0 ? Math.PI : 0;
          g.globalAlpha = al;
          S.ink(g, S.path().arc(0, 0, r, mid - span * (0.7 + 0.3 * am), mid + span * (0.7 + 0.3 * am), 14).pts, 1.5, 2.5 + 9 * (1 - u) * am, { color: u < 0.45 ? S.pal.bright : S.pal.mid });
        }
        g.restore();
      }
    },

    // ear-dial VU rings + lamps (head space, on the outer half of each dial)
    _overlay_off(g, w, c) { // disabled: props that belonged to the old mascot
    
      const S = c.style, m = c.mem, lv = Math.min(1, (m.lvl || 0) * 1.7), t = c.t, N = 9;
      for (const s of [-1, 1]) {
        g.save(); g.translate(s * 172, 8);
        const base = s < 0 ? Math.PI : 0;
        // which segments are lit: level plus a little per-ear flicker that follows the audio, smooth in time
        const fl = lv * (0.9 + 0.1 * Math.sin(t * 13 + s * 2));
        for (let i = 0; i < N; i++) {
          const k = Math.abs(i - (N - 1) / 2) / ((N - 1) / 2); // 0 centre -> 1 ends
          const on = S.clamp01((fl * 1.15 - k) * 4);
          const a = base + (i / (N - 1) - 0.5) * 2.0 * s;
          const ca = Math.cos(a), sa = Math.sin(a);
          g.globalAlpha = w * (0.3 + 0.7 * on);
          S.ink(g, [ca * 29, sa * 29, ca * 40, sa * 40], 6, 6, { taper: 0, color: on > 0.5 ? (k < 0.3 && lv > 0.6 ? S.pal.hot : S.pal.bright) : S.pal.mid });
        }
        // outer pickup arc hugging the dial, brightens with the level
        g.globalAlpha = w * (0.2 + 0.8 * lv);
        S.ink(g, S.path().arc(0, 0, 50, base - 0.95, base + 0.95, 16).pts, 1, 4 + 3 * lv, { color: S.pal.bright });
        // centre lamp: a soft pulse with the level
        g.globalAlpha = w * (0.35 + 0.65 * lv);
        S.fill(g, S.path().ell(0, 0, 9 + 4 * lv, 9 + 4 * lv, 18).pts, lv > 0.55 ? S.pal.hot : S.pal.bright);
        g.restore();
      }
    },
  });
})();
