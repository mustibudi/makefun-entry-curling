// Button Weight: drag to throw, sweep to carry it further.
// Physics and scoring live in logic.js; this file is input, the
// computer opponent, and all the drawing.
(function () {
  "use strict";
  var C = window.Curling;
  var S = C.SHEET;
  var canvas = document.getElementById("ice");
  var ctx = canvas.getContext("2d");

  var ENDS = 4;
  var STONES_PER_END = 4;
  var TEAM = {
    you: { name: "You", main: "#e2483d", dark: "#a82a21", light: "#ff8a7a" },
    cpu: { name: "CPU", main: "#f2b63c", dark: "#b97f14", light: "#ffd98a" }
  };

  var state = null;
  var aim = null; // {x, y} pointer while dragging
  var curlChoice = 0;
  var sweepingHeld = false;
  var particles = [];
  var lastTime = 0;

  function freshGame() {
    return {
      end: 1,
      score: { you: 0, cpu: 0 },
      starter: "you", // throws first, so the other side has hammer
      stones: [],
      thrown: { you: 0, cpu: 0 },
      turn: "you",
      phase: "aim", // aim | sliding | cpuWait | endDone | gameDone
      current: null, // stone on its way
      cpuTimer: 0,
      cpuPlan: null,
      message: ""
    };
  }

  function other(team) { return team === "you" ? "cpu" : "you"; }

  function stonesLeft(team) { return STONES_PER_END - state.thrown[team]; }

  function setMessage(text) {
    state.message = text;
    document.getElementById("message").textContent = text;
  }

  function refreshBoard() {
    document.getElementById("endNum").textContent = state.end + " / " + ENDS;
    document.getElementById("scoreYou").textContent = state.score.you;
    document.getElementById("scoreCpu").textContent = state.score.cpu;
    document.getElementById("turnName").textContent =
      state.phase === "gameDone" ? "—" : TEAM[state.turn].name;
  }

  // ---- throw setup -------------------------------------------------

  function placeThrowStone() {
    var stone = C.makeStone(state.turn, S.hackX, S.centreY);
    stone.seed = Math.random() * 1000;
    state.stones.push(stone);
    state.current = stone;
    return stone;
  }

  function beginTurn() {
    if (stonesLeft("you") === 0 && stonesLeft("cpu") === 0) {
      finishEnd();
      return;
    }
    placeThrowStone();
    if (state.turn === "you") {
      state.phase = "aim";
      setMessage((state.note || "") + "Your throw — " + stonesLeft("you") + " stone" +
        (stonesLeft("you") > 1 ? "s" : "") + " left this end. Drag from the red stone.");
    } else {
      state.phase = "cpuWait";
      state.cpuTimer = 0.9;
      state.cpuPlan = planCpuThrow();
      setMessage((state.note || "") + "CPU is reading the ice…");
    }
    state.note = "";
    refreshBoard();
  }

  function launch(stone, vx, vy, spin) {
    stone.vx = vx; stone.vy = vy; stone.spin = spin;
    stone.moving = true;
    stone.touched = false;
    state.thrown[stone.team]++;
    state.phase = "sliding";
    aim = null;
    refreshBoard();
  }

  // Drag vector -> throw velocity. A short drag is a soft draw,
  // dragging most of the sheet is takeout weight.
  function dragVelocity(stone, px, py) {
    var dx = px - stone.x, dy = py - stone.y;
    var len = Math.hypot(dx, dy);
    if (len < 30) return null;
    var power = Math.min(505, 150 + len * 0.52);
    return { vx: dx / len * power, vy: dy / len * power, power: power };
  }

  // The computer: draw to the button, or hit the stone that is
  // beating it. Aim is good but not perfect, and it forgets the
  // curl a little now and then.
  function planCpuThrow() {
    var stone = state.current;
    var mine = state.stones.filter(function (s) {
      return s.team === "cpu" && C.inHouse(s);
    });
    var theirs = state.stones.filter(function (s) {
      return s.team === "you" && C.inHouse(s);
    }).sort(function (a, b) { return C.distToButton(a) - C.distToButton(b); });
    var myBest = mine.length
      ? Math.min.apply(null, mine.map(C.distToButton)) : Infinity;

    var targetX, targetY, extra = 0, call;
    if (theirs.length && C.distToButton(theirs[0]) < myBest &&
        Math.random() < 0.65) {
      targetX = theirs[0].x; targetY = theirs[0].y;
      extra = 95; // hit weight, drive it out the back
      call = "CPU calls the takeout.";
    } else if (theirs.length && Math.random() < 0.4) {
      // freeze onto the shot stone
      targetX = theirs[0].x - S.stoneR * 2 - 4;
      targetY = theirs[0].y;
      call = "CPU tries to freeze onto yours.";
    } else {
      targetX = S.houseX + (Math.random() * 56 - 28);
      targetY = S.centreY + (Math.random() * 68 - 34);
      call = "CPU draws toward the button.";
    }

    var spin = targetY >= S.centreY ? -1 : 1;
    if (Math.random() < 0.25) spin = 0;
    // aim off to the side the curl will bring it back from
    var aimY = targetY - spin * 34;
    var dist = Math.hypot(targetX - stone.x, aimY - stone.y);
    var speed = C.speedForDistance(dist + extra) * (0.968 + Math.random() * 0.062);
    var ang = Math.atan2(aimY - stone.y, targetX - stone.x) +
      (Math.random() - 0.5) * 0.022;
    return {
      vx: Math.cos(ang) * speed, vy: Math.sin(ang) * speed,
      spin: spin, call: call
    };
  }

  // ---- flow after a stone stops ------------------------------------

  function afterSlide() {
    var thrown = state.current;
    var verdict = C.settle(state.stones, thrown);
    if (verdict === "short") {
      state.note = TEAM[thrown.team].name +
        " came up short of the hog line, stone comes off. ";
    } else if (thrown.out) {
      state.note = TEAM[thrown.team].name + " threw it through the house. ";
    }
    state.current = null;
    state.turn = other(state.turn);
    // whoever still has stones throws; both run out together normally
    if (stonesLeft(state.turn) === 0 && stonesLeft(other(state.turn)) > 0) {
      state.turn = other(state.turn);
    }
    beginTurn();
  }

  function finishEnd() {
    var result = C.scoreEnd(state.stones);
    var banner = document.getElementById("banner");
    if (result.team) state.score[result.team] += result.points;
    refreshBoard();

    var headline, detail;
    if (!result.team) {
      headline = "Blank end";
      detail = "Nobody home in the house. No score, hammer stays put.";
    } else {
      headline = TEAM[result.team].name + " score" +
        (result.team === "you" ? "" : "s") + " " + result.points;
      detail = "Closest stone sat " +
        Math.max(1, Math.round(result.best)) + " px from the button.";
    }

    if (state.end >= ENDS) {
      state.phase = "gameDone";
      var you = state.score.you, cpu = state.score.cpu;
      headline = you === cpu ? "Dead even" :
        (you > cpu ? "You take the game" : "CPU takes the game");
      detail = "Final score " + you + " – " + cpu + " over " + ENDS + " ends.";
      banner.innerHTML = "<h2>" + headline + "</h2><p>" + detail + "</p>" +
        '<button type="button" class="primary" id="againBtn">play again</button>';
      banner.classList.remove("hidden");
      document.getElementById("againBtn").addEventListener("click", startGame);
      setMessage(detail);
    } else {
      state.phase = "endDone";
      banner.innerHTML = "<h2>" + headline + "</h2><p>" + detail +
        " Score: you " + state.score.you + " – " + state.score.cpu +
        ' CPU.</p><button type="button" class="primary" id="nextBtn">' +
        "end " + (state.end + 1) + " &rarr;</button>";
      banner.classList.remove("hidden");
      document.getElementById("nextBtn").addEventListener("click", function () {
        // loser of the end throws first next end (winner keeps hammer);
        // a blank end keeps the same order
        if (result.team) state.starter = other(result.team);
        state.end++;
        state.stones = [];
        state.thrown = { you: 0, cpu: 0 };
        state.turn = state.starter;
        banner.classList.add("hidden");
        beginTurn();
      });
      setMessage(headline + ". " + detail);
    }
    refreshBoard();
  }

  function startGame() {
    state = freshGame();
    particles = [];
    document.getElementById("banner").classList.add("hidden");
    beginTurn();
  }

  // ---- update --------------------------------------------------------

  function cpuSweeping() {
    // the computer sweeps its own stone when it looks light
    var s = state.current;
    return state.phase === "sliding" && s && s.team === "cpu" &&
      s.x < S.houseX - 60 && C.speed(s) < 215 && C.speed(s) > 40;
  }

  function update(dt) {
    if (state.phase === "cpuWait") {
      state.cpuTimer -= dt;
      if (state.cpuTimer <= 0) {
        setMessage(state.cpuPlan.call);
        launch(state.current, state.cpuPlan.vx, state.cpuPlan.vy,
               state.cpuPlan.spin);
      }
      return;
    }
    if (state.phase !== "sliding") return;

    var sweeping = null;
    if (state.current && !state.current.out) {
      if ((sweepingHeld && state.current.team === "you") || cpuSweeping()) {
        sweeping = state.current;
      }
    }
    state.sweepingNow = !!sweeping;

    var touchedBefore = state.stones.filter(function (s) { return s.touched; }).length;
    var stillMoving = false;
    var steps = Math.max(1, Math.round(dt / (1 / 240)));
    for (var i = 0; i < steps; i++) {
      stillMoving = C.step(state.stones, dt / steps, sweeping);
    }
    var touchedAfter = state.stones.filter(function (s) { return s.touched; }).length;
    if (touchedAfter > touchedBefore && state.current) {
      burst(state.current.x, state.current.y);
    }
    if (sweeping) spray(sweeping);

    if (!stillMoving) {
      state.sweepingNow = false;
      afterSlide();
    }
  }

  function burst(x, y) {
    for (var i = 0; i < 16; i++) {
      var a = Math.random() * Math.PI * 2, v = 30 + Math.random() * 90;
      particles.push({ x: x, y: y, vx: Math.cos(a) * v, vy: Math.sin(a) * v,
                       life: 0.45, r: 1.6 + Math.random() * 2.2 });
    }
  }

  function spray(stone) {
    for (var i = 0; i < 3; i++) {
      particles.push({
        x: stone.x + 14 + Math.random() * 16,
        y: stone.y + (Math.random() - 0.5) * 44,
        vx: 40 + Math.random() * 70, vy: (Math.random() - 0.5) * 60,
        life: 0.35, r: 1.2 + Math.random() * 1.8
      });
    }
  }

  // ---- drawing -------------------------------------------------------

  var iceLayer = document.createElement("canvas");
  iceLayer.width = S.w; iceLayer.height = S.h;

  function paintIce() {
    var g = iceLayer.getContext("2d");
    // boards top and bottom
    var board = g.createLinearGradient(0, 0, 0, S.h);
    board.addColorStop(0, "#5d3d22");
    board.addColorStop(0.07, "#7a5330");
    board.addColorStop(0.93, "#7a5330");
    board.addColorStop(1, "#54371e");
    g.fillStyle = board;
    g.fillRect(0, 0, S.w, S.h);
    g.strokeStyle = "rgba(0,0,0,0.25)";
    for (var x = 0; x < S.w; x += 64) {
      g.beginPath(); g.moveTo(x, 0); g.lineTo(x, 30); g.stroke();
      g.beginPath(); g.moveTo(x, S.h - 30); g.lineTo(x, S.h); g.stroke();
    }
    g.fillStyle = "rgba(255,240,214,0.92)";
    g.font = "700 17px 'Segoe UI', sans-serif";
    g.textAlign = "center";
    g.fillText("B U T T O N   W E I G H T   C U R L I N G   C L U B", S.w / 2, 21);
    g.fillText("S W E E P   H A R D   ·   D R A W   T O   T H E   B U T T O N", S.w / 2, S.h - 9);

    // the sheet itself
    var ice = g.createLinearGradient(0, 30, 0, S.h - 30);
    ice.addColorStop(0, "#cfe6f7");
    ice.addColorStop(0.5, "#eef7fd");
    ice.addColorStop(1, "#c9e2f4");
    g.fillStyle = ice;
    g.fillRect(0, 30, S.w, S.h - 60);

    // skate shine streaks
    g.globalAlpha = 0.16;
    g.fillStyle = "#ffffff";
    for (var i = 0; i < 26; i++) {
      var sy = 44 + Math.random() * (S.h - 88);
      g.fillRect(Math.random() * 700, sy, 120 + Math.random() * 260, 3);
    }
    g.globalAlpha = 1;

    // pebbled ice speckle
    for (i = 0; i < 2600; i++) {
      g.fillStyle = Math.random() < 0.5
        ? "rgba(255,255,255,0.5)" : "rgba(140,180,215,0.35)";
      g.fillRect(Math.random() * S.w, 32 + Math.random() * (S.h - 64), 2, 2);
    }

    // centre line
    g.strokeStyle = "rgba(70,120,175,0.55)";
    g.lineWidth = 2;
    g.setLineDash([10, 8]);
    g.beginPath(); g.moveTo(0, S.centreY); g.lineTo(S.w, S.centreY); g.stroke();
    g.setLineDash([]);

    // tee line through the house, back line
    g.strokeStyle = "rgba(70,120,175,0.8)";
    g.lineWidth = 3;
    g.beginPath(); g.moveTo(S.houseX, 34); g.lineTo(S.houseX, S.h - 34); g.stroke();
    g.strokeStyle = "rgba(60,90,140,0.65)";
    g.beginPath(); g.moveTo(S.backX, 34); g.lineTo(S.backX, S.h - 34); g.stroke();

    // hog lines, the red ones that matter
    [S.hogNearX, S.hogFarX].forEach(function (hx) {
      g.fillStyle = "rgba(206,52,44,0.85)";
      g.fillRect(hx - 5, 34, 10, S.h - 68);
      g.fillStyle = "rgba(255,255,255,0.75)";
      g.fillRect(hx - 1, 34, 2, S.h - 68);
    });

    // the house: blue, white, red, button
    function ring(r, fill) {
      g.beginPath();
      g.arc(S.houseX, S.houseY, r, 0, Math.PI * 2);
      g.fillStyle = fill;
      g.fill();
    }
    ring(S.houseR, "#2f6fb4");
    ring(S.houseR * 0.66, "#f4f9fd");
    ring(S.houseR * 0.4, "#d2402f");
    ring(S.houseR * 0.16, "#f7fbfe");
    g.beginPath();
    g.arc(S.houseX, S.houseY, S.houseR, 0, Math.PI * 2);
    g.strokeStyle = "rgba(20,50,90,0.5)";
    g.lineWidth = 2;
    g.stroke();
    // button cross
    g.strokeStyle = "#2f6fb4";
    g.lineWidth = 3;
    g.beginPath();
    g.moveTo(S.houseX - 11, S.houseY); g.lineTo(S.houseX + 11, S.houseY);
    g.moveTo(S.houseX, S.houseY - 11); g.lineTo(S.houseX, S.houseY + 11);
    g.stroke();

    // hack: the foothold the thrower pushes from
    g.fillStyle = "#33475e";
    g.fillRect(S.hackX - 34, S.centreY - 26, 10, 20);
    g.fillRect(S.hackX - 34, S.centreY + 6, 10, 20);
    g.fillStyle = "rgba(51,71,94,0.75)";
    g.font = "600 12px 'Segoe UI', sans-serif";
    g.fillText("HACK", S.hackX - 29, S.centreY + 48);
    g.fillText("HOG LINE", S.hogFarX, 52);
    g.fillText("BACK LINE", S.backX - 6, 52);
  }

  function drawStone(s, now) {
    if (s.out) return;
    var t = TEAM[s.team];
    // soft shadow
    ctx.beginPath();
    ctx.ellipse(s.x + 3, s.y + 6, S.stoneR, S.stoneR * 0.82, 0, 0, Math.PI * 2);
    ctx.fillStyle = "rgba(25,55,90,0.30)";
    ctx.fill();
    // granite body
    var body = ctx.createRadialGradient(
      s.x - 6, s.y - 7, 3, s.x, s.y, S.stoneR + 2);
    body.addColorStop(0, "#f2f4f6");
    body.addColorStop(0.55, "#c3ccd4");
    body.addColorStop(1, "#79858f");
    ctx.beginPath();
    ctx.arc(s.x, s.y, S.stoneR, 0, Math.PI * 2);
    ctx.fillStyle = body;
    ctx.fill();
    ctx.strokeStyle = "rgba(40,55,70,0.55)";
    ctx.lineWidth = 1.5;
    ctx.stroke();
    // granite flecks, fixed per stone
    ctx.fillStyle = "rgba(70,85,100,0.5)";
    for (var i = 0; i < 9; i++) {
      var a = s.seed + i * 2.4, r = 4 + (i * 37 % 11);
      ctx.fillRect(s.x + Math.cos(a) * r, s.y + Math.sin(a) * r, 2, 2);
    }
    // coloured top and handle; handle slowly turns with the curl
    ctx.beginPath();
    ctx.arc(s.x, s.y, S.stoneR * 0.62, 0, Math.PI * 2);
    ctx.fillStyle = t.main;
    ctx.fill();
    ctx.strokeStyle = t.dark;
    ctx.lineWidth = 2;
    ctx.stroke();
    var turn = s.spin * now * 0.0006 + s.seed;
    ctx.save();
    ctx.translate(s.x, s.y);
    ctx.rotate(turn);
    ctx.fillStyle = t.dark;
    ctx.fillRect(-2.5, -S.stoneR * 0.5, 5, S.stoneR * 0.5);
    ctx.beginPath();
    ctx.arc(0, -S.stoneR * 0.52, 4.6, 0, Math.PI * 2);
    ctx.fillStyle = t.light;
    ctx.fill();
    ctx.strokeStyle = t.dark;
    ctx.lineWidth = 1.5;
    ctx.stroke();
    ctx.restore();
    // shine
    ctx.beginPath();
    ctx.ellipse(s.x - 6, s.y - 8, 6, 3.4, -0.6, 0, Math.PI * 2);
    ctx.fillStyle = "rgba(255,255,255,0.65)";
    ctx.fill();
  }

  function drawTrail(s) {
    if (s.trail.length < 2 || s.out) return;
    ctx.beginPath();
    ctx.moveTo(s.trail[0].x, s.trail[0].y);
    s.trail.forEach(function (p) { ctx.lineTo(p.x, p.y); });
    ctx.strokeStyle = s.team === "you"
      ? "rgba(226,72,61,0.35)" : "rgba(242,182,60,0.4)";
    ctx.lineWidth = 5;
    ctx.lineCap = "round";
    ctx.stroke();
  }

  // Simple curler crouched at the hack, arm on the stone.
  function drawThrower(team, stone) {
    var t = TEAM[team];
    var x = stone.x - 44, y = stone.y;
    ctx.save();
    ctx.translate(x, y);
    // trailing leg stretched back
    ctx.strokeStyle = "#22384f";
    ctx.lineWidth = 9;
    ctx.lineCap = "round";
    ctx.beginPath(); ctx.moveTo(6, 4); ctx.lineTo(-34, 20); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(6, 4); ctx.lineTo(16, 22); ctx.stroke();
    // torso leaning into the slide
    ctx.strokeStyle = t.main;
    ctx.lineWidth = 15;
    ctx.beginPath(); ctx.moveTo(4, 2); ctx.lineTo(26, -16); ctx.stroke();
    // arm reaching to the handle
    ctx.strokeStyle = t.dark;
    ctx.lineWidth = 7;
    ctx.beginPath(); ctx.moveTo(26, -14); ctx.lineTo(44, -2); ctx.stroke();
    // head with a team cap
    ctx.beginPath(); ctx.arc(32, -26, 10, 0, Math.PI * 2);
    ctx.fillStyle = "#f0c39a"; ctx.fill();
    ctx.beginPath(); ctx.arc(32, -29, 10, Math.PI, Math.PI * 2);
    ctx.fillStyle = t.dark; ctx.fill();
    ctx.fillRect(38, -31, 12, 4);
    ctx.restore();
  }

  function drawBrooms(stone, now) {
    var wob = Math.sin(now * 0.045) * 9;
    [-30, 30].forEach(function (side) {
      var bx = stone.x + 30, by = stone.y + side + wob * Math.sign(side);
      ctx.strokeStyle = "#6b4a2a";
      ctx.lineWidth = 4;
      ctx.lineCap = "round";
      ctx.beginPath();
      ctx.moveTo(bx - 6, by - 34 * Math.sign(side));
      ctx.lineTo(bx, by);
      ctx.stroke();
      ctx.fillStyle = "#2f6fb4";
      ctx.fillRect(bx - 13, by - 5, 26, 10);
      ctx.fillStyle = "#f2b63c";
      ctx.fillRect(bx - 13, by - 5, 26, 3);
    });
  }

  // Dotted preview of where this drag would send the stone,
  // curl and all. Stops at the first stone it would meet.
  function drawAim(stone) {
    if (!aim) {
      // gentle hint ring around the stone before the first drag
      ctx.beginPath();
      ctx.arc(stone.x, stone.y, S.stoneR + 9, 0, Math.PI * 2);
      ctx.strokeStyle = "rgba(226,72,61,0.55)";
      ctx.lineWidth = 2.5;
      ctx.setLineDash([6, 6]);
      ctx.stroke();
      ctx.setLineDash([]);
      ctx.fillStyle = "rgba(30,60,95,0.85)";
      ctx.font = "600 15px 'Segoe UI', sans-serif";
      ctx.textAlign = "left";
      ctx.fillText("drag from here →", stone.x + 34, stone.y - 30);
      return;
    }
    var v = dragVelocity(stone, aim.x, aim.y);
    if (!v) return;
    var ghost = C.makeStone(stone.team, stone.x, stone.y);
    ghost.vx = v.vx; ghost.vy = v.vy; ghost.spin = curlChoice;
    ghost.moving = true;
    var others = state.stones.filter(function (s) {
      return s !== stone && !s.out;
    }).map(function (s) {
      var copy = C.makeStone(s.team, s.x, s.y);
      copy.seed = s.seed;
      return copy;
    });
    var sim = [ghost].concat(others);
    ctx.fillStyle = "rgba(30,80,140,0.75)";
    var last = null;
    for (var i = 0; i < 1400 && ghost.moving && !ghost.out; i++) {
      C.step(sim, 1 / 120, null);
      if (i % 16 === 0) {
        ctx.beginPath();
        ctx.arc(ghost.x, ghost.y, 3.4, 0, Math.PI * 2);
        ctx.fill();
      }
      last = { x: ghost.x, y: ghost.y };
    }
    if (last) {
      ctx.beginPath();
      ctx.arc(last.x, last.y, S.stoneR, 0, Math.PI * 2);
      ctx.strokeStyle = ghost.out || last.x - S.stoneR < S.hogFarX
        ? "rgba(206,52,44,0.9)" : "rgba(30,120,70,0.9)";
      ctx.lineWidth = 3;
      ctx.stroke();
    }
    // weight meter
    var frac = (v.power - 150) / (505 - 150);
    ctx.fillStyle = "rgba(20,45,75,0.8)";
    ctx.fillRect(24, S.h - 84, 190, 16);
    ctx.fillStyle = frac < 0.55 ? "#3d9e63" : (frac < 0.8 ? "#f2b63c" : "#e2483d");
    ctx.fillRect(26, S.h - 82, 186 * Math.max(0, Math.min(1, frac)), 12);
    ctx.fillStyle = "#12314f";
    ctx.font = "700 13px 'Segoe UI', sans-serif";
    ctx.textAlign = "left";
    ctx.fillText("WEIGHT", 24, S.h - 92);
  }

  // Stones still to throw, racked along the near board.
  function drawRack() {
    [["you", 58], ["cpu", S.h - 58]].forEach(function (row) {
      var team = row[0], y = row[1];
      for (var i = 0; i < stonesLeft(team); i++) {
        var mini = C.makeStone(team, 46 + i * 42, y);
        mini.seed = i * 1.7 + (team === "cpu" ? 9 : 0);
        ctx.save();
        ctx.translate(mini.x, mini.y);
        ctx.scale(0.62, 0.62);
        ctx.translate(-mini.x, -mini.y);
        drawStone(mini, 0);
        ctx.restore();
      }
    });
  }

  function draw(now, dt) {
    ctx.drawImage(iceLayer, 0, 0);
    state.stones.forEach(drawTrail);
    drawRack();

    if ((state.phase === "aim" || state.phase === "cpuWait") && state.current) {
      drawThrower(state.turn, state.current);
      if (state.phase === "aim") drawAim(state.current);
    }
    // settled stones first, the sliding one on top
    state.stones.forEach(function (s) {
      if (s !== state.current) drawStone(s, now);
    });
    if (state.current) drawStone(state.current, now);

    if (state.sweepingNow && state.current && !state.current.out) {
      drawBrooms(state.current, now);
      ctx.fillStyle = "rgba(18,49,79,0.9)";
      ctx.font = "800 20px 'Segoe UI', sans-serif";
      ctx.textAlign = "center";
      ctx.fillText("SWEEPING!", state.current.x + 10, state.current.y - 52);
    }

    particles = particles.filter(function (p) { return p.life > 0; });
    particles.forEach(function (p) {
      p.life -= dt;
      p.x += p.vx * dt; p.y += p.vy * dt;
      ctx.beginPath();
      ctx.arc(p.x, p.y, p.r, 0, Math.PI * 2);
      ctx.fillStyle = "rgba(255,255,255,0.85)";
      ctx.fill();
    });
  }

  function frame(now) {
    var dt = Math.min(0.05, (now - lastTime) / 1000 || 0.016);
    lastTime = now;
    update(dt);
    draw(now, dt);
    requestAnimationFrame(frame);
  }

  // ---- input -----------------------------------------------------------

  function pointerPos(e) {
    var r = canvas.getBoundingClientRect();
    return {
      x: (e.clientX - r.left) * S.w / r.width,
      y: (e.clientY - r.top) * S.h / r.height
    };
  }

  canvas.addEventListener("pointerdown", function (e) {
    canvas.setPointerCapture(e.pointerId);
    if (state.phase === "aim" && state.turn === "you") {
      aim = pointerPos(e);
    } else if (state.phase === "sliding") {
      sweepingHeld = true;
    }
  });
  canvas.addEventListener("pointermove", function (e) {
    if (aim && state.phase === "aim") aim = pointerPos(e);
  });
  canvas.addEventListener("pointerup", function (e) {
    sweepingHeld = false;
    if (state.phase !== "aim" || !aim) { aim = null; return; }
    var v = dragVelocity(state.current, aim.x, aim.y);
    aim = null;
    if (!v) {
      setMessage("Too soft a drag — pull further for more weight.");
      return;
    }
    setMessage("Away it goes. Hold Space to sweep.");
    launch(state.current, v.vx, v.vy, curlChoice);
  });
  canvas.addEventListener("pointercancel", function () {
    aim = null; sweepingHeld = false;
  });

  window.addEventListener("keydown", function (e) {
    if (e.code === "Space") {
      sweepingHeld = true;
      e.preventDefault();
    }
    if (e.key === "q" || e.key === "Q") setCurl(-1);
    if (e.key === "w" || e.key === "W") setCurl(0);
    if (e.key === "e" || e.key === "E") setCurl(1);
  });
  window.addEventListener("keyup", function (e) {
    if (e.code === "Space") sweepingHeld = false;
  });

  var sweepBtn = document.getElementById("sweepBtn");
  sweepBtn.addEventListener("pointerdown", function () {
    sweepingHeld = true;
    sweepBtn.classList.add("sweeping");
  });
  ["pointerup", "pointerleave", "pointercancel"].forEach(function (ev) {
    sweepBtn.addEventListener(ev, function () {
      sweepingHeld = false;
      sweepBtn.classList.remove("sweeping");
    });
  });

  function setCurl(v) {
    curlChoice = v;
    document.getElementById("curlLeft").classList.toggle("on", v === -1);
    document.getElementById("curlNone").classList.toggle("on", v === 0);
    document.getElementById("curlRight").classList.toggle("on", v === 1);
  }
  document.getElementById("curlLeft").addEventListener("click", function () { setCurl(-1); });
  document.getElementById("curlNone").addEventListener("click", function () { setCurl(0); });
  document.getElementById("curlRight").addEventListener("click", function () { setCurl(1); });
  document.getElementById("newGame").addEventListener("click", startGame);

  paintIce();
  startGame();
  requestAnimationFrame(frame);
})();
