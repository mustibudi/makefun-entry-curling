// Curling rules + physics, kept apart from the drawing code so the
// numbers can be checked headlessly with plain node.
// World units are pixels on a 1000x560 sheet. Stones slide left to
// right, from the hack toward the house.
(function (root) {
  "use strict";

  var SHEET = {
    w: 1000,
    h: 560,
    centreY: 280,
    hackX: 96,
    hogNearX: 262, // first hog line, just decoration for the thrower
    hogFarX: 636, // a stone must fully cross this to stay in play
    backX: 952, // centre past this and the stone is gone
    sideY: 238, // centre further than this from the middle = out
    houseX: 820,
    houseY: 280,
    houseR: 112, // outer (blue) ring
    stoneR: 17
  };

  var FRICTION = 88; // px/s^2 of plain ice drag
  var SWEPT_FRICTION = 66; // sweeping warms the ice, stone runs longer
  var CURL = 17; // sideways pull at full spin, grows as the stone slows
  var REST = 0.92; // granite on granite keeps most of the energy

  function makeStone(team, x, y) {
    return {
      team: team, // "you" or "cpu"
      x: x, y: y, vx: 0, vy: 0,
      spin: 0, // -1 curls up-screen, +1 down-screen
      moving: false,
      out: false,
      touched: false, // has bumped another stone this throw
      trail: []
    };
  }

  function speed(s) { return Math.hypot(s.vx, s.vy); }

  // One physics step. `sweeping` is the stone being swept, or null.
  // Returns true while anything is still moving.
  function step(stones, dt, sweeping) {
    var anyMoving = false;
    var i, s;
    for (i = 0; i < stones.length; i++) {
      s = stones[i];
      if (s.out || !s.moving) continue;
      var sp = speed(s);
      if (sp <= 0) { s.moving = false; continue; }
      anyMoving = true;

      // Curl: sideways drift, stronger late in the slide when the
      // stone is slow. Sweeping straightens it out a bit.
      if (s.spin !== 0 && sp > 4) {
        var grip = Math.min(1, 150 / sp);
        var pull = CURL * s.spin * grip * (s === sweeping ? 0.45 : 1);
        var px = -s.vy / sp, py = s.vx / sp; // perpendicular to travel
        s.vx += px * pull * dt;
        s.vy += py * pull * dt;
      }

      var drag = (s === sweeping ? SWEPT_FRICTION : FRICTION) * dt;
      var next = Math.max(0, sp - drag);
      if (next === 0) {
        s.vx = 0; s.vy = 0; s.moving = false;
      } else {
        s.vx *= next / sp;
        s.vy *= next / sp;
        s.x += s.vx * dt;
        s.y += s.vy * dt;
      }
      if (s.trail.length === 0 ||
          Math.hypot(s.x - s.trail[s.trail.length - 1].x,
                     s.y - s.trail[s.trail.length - 1].y) > 9) {
        s.trail.push({ x: s.x, y: s.y });
        if (s.trail.length > 90) s.trail.shift();
      }
    }

    // Stone on stone: equal mass, swap the velocity along the line
    // joining the centres, keep the rest. Slight energy loss.
    for (i = 0; i < stones.length; i++) {
      for (var j = i + 1; j < stones.length; j++) {
        var a = stones[i], b = stones[j];
        if (a.out || b.out) continue;
        var dx = b.x - a.x, dy = b.y - a.y;
        var d = Math.hypot(dx, dy);
        var min = SHEET.stoneR * 2;
        if (d === 0 || d >= min) continue;
        var nx = dx / d, ny = dy / d;
        var push = (min - d) / 2;
        a.x -= nx * push; a.y -= ny * push;
        b.x += nx * push; b.y += ny * push;
        var rel = (a.vx - b.vx) * nx + (a.vy - b.vy) * ny;
        if (rel > 0) {
          a.vx -= rel * nx * REST; a.vy -= rel * ny * REST;
          b.vx += rel * nx * REST; b.vy += rel * ny * REST;
          a.moving = speed(a) > 1;
          b.moving = speed(b) > 1;
          a.touched = b.touched = true;
          anyMoving = true;
        }
      }
    }

    // Off the sheet sideways or through the back: gone right away.
    for (i = 0; i < stones.length; i++) {
      s = stones[i];
      if (s.out) continue;
      if (Math.abs(s.y - SHEET.centreY) > SHEET.sideY || s.x > SHEET.backX) {
        s.out = true; s.moving = false; s.vx = 0; s.vy = 0;
      }
    }
    return anyMoving;
  }

  // After everything stops: a thrown stone that never crossed the far
  // hog line (and touched nothing) gets taken off, same as the real
  // rule. Stones knocked back short of the line stay where they lie.
  function settle(stones, thrown) {
    if (thrown && !thrown.out && !thrown.touched &&
        thrown.x - SHEET.stoneR < SHEET.hogFarX) {
      thrown.out = true;
      return "short";
    }
    return null;
  }

  function distToButton(s) {
    return Math.hypot(s.x - SHEET.houseX, s.y - SHEET.houseY);
  }

  function inHouse(s) {
    return !s.out && distToButton(s) <= SHEET.houseR + SHEET.stoneR;
  }

  // Classic scoring: only the team with the closest stone scores, one
  // point per stone of theirs sitting closer than the other team's
  // best. Stones outside the house never count.
  function scoreEnd(stones) {
    var live = stones.filter(inHouse)
      .map(function (s) { return { team: s.team, d: distToButton(s) }; })
      .sort(function (p, q) { return p.d - q.d; });
    if (live.length === 0) return { team: null, points: 0, best: null };
    var winner = live[0].team;
    var points = 0;
    for (var i = 0; i < live.length; i++) {
      if (live[i].team !== winner) break;
      points++;
    }
    return { team: winner, points: points, best: live[0].d };
  }

  // Speed needed to slide `dist` pixels and stop right there.
  function speedForDistance(dist, swept) {
    return Math.sqrt(2 * (swept ? SWEPT_FRICTION : FRICTION) * dist);
  }

  var api = {
    SHEET: SHEET, FRICTION: FRICTION, SWEPT_FRICTION: SWEPT_FRICTION,
    makeStone: makeStone, step: step, settle: settle, speed: speed,
    distToButton: distToButton, inHouse: inHouse, scoreEnd: scoreEnd,
    speedForDistance: speedForDistance
  };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  root.Curling = api;
})(typeof window !== "undefined" ? window : globalThis);
