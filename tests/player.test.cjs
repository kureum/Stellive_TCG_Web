const test = require("node:test");
const assert = require("node:assert/strict");
const { createAuth } = require("../server/auth.cjs");
const { createMatchServer } = require("../server/index.cjs");
const origin = "http://localhost:3000";
async function setup(t, now, options = {}) {
  const inbox = [];
  const auth = await createAuth({
    origin,
    file: ":memory:",
    secret: require("node:crypto").randomBytes(32).toString("hex"),
    deliver: async (m) => {
      inbox.push(m);
    },
    ...options,
  });
  const server = createMatchServer({ auth, now }).listen(0, "127.0.0.1");
  await require("node:events").once(server, "listening");
  t.after(() => {
    server.close();
    auth.db.close();
  });
  function client() {
    let cookie = "";
    return async (action, body = {}, status = 200) => {
      const r = await fetch("http://127.0.0.1:" + server.address().port + (action.startsWith("/") ? action : "/api/player/" + action), {
        method: "POST",
        headers: { origin, cookie, "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
      const data = await r.json();
      assert.equal(r.status, status, action + JSON.stringify(data));
      if (r.headers.has("set-cookie"))
        cookie = r.headers
          .getSetCookie()
          .map((x) => x.split(";")[0])
          .join("; ");
      return data;
    };
  }
  const token = () => decodeURIComponent(inbox.at(-1).url.split("=")[1]);
  return { client, token, db: auth.db };
}
const credentials = { email: "player@example.org", password: "a-long-password" };
test("verified session, duplicate signup, logout and reset", async (t) => {
  const { client, token } = await setup(t),
    a = client(),
    b = client();
  await a("me", {}, 401);
  await a("signup", credentials);
  await a("login", credentials, 400);
  await a("verify", { token: token() });
  await a("login", credentials);
  const me = await a("me");
  await a("signup", { ...credentials, password: "different" });
  await a("logout");
  await a("me", {}, 401);
  await b("login", credentials);
  await a("forgot", credentials);
  const change = { token: token(), password: "new-password" };
  await a("reset", change);
  await a("reset", change, 400);
  await b("me", {}, 401);
  await a("login", credentials, 400);
  await a("login", { ...credentials, password: change.password });
  assert.equal((await a("me")).id, me.id);
});
async function account(ctx, email) {
  const call = ctx.client(),
    login = { ...credentials, email };
  await call("signup", login);
  await call("verify", { token: ctx.token() });
  await call("login", login);
  const owner = (await call("me")).id;
  return (op, data, status) => call(op, { owner, ...data }, status);
}
test("private profile, preset, inventory and ledger", async (t) => {
  const ctx = await setup(t),
    a = await account(ctx, credentials.email),
    b = await account(ctx, "b@example.org");
  const owner = (await a("me")).id;
  await a("nickname", { adjective: "졸린", noun: "아르냥" });
  await a("nickname", { adjective: "invalid", noun: "아르냥" }, 400);
  const preset = { slot: 1, name: "내 덱", ids: ["IDOL-STL04"] };
  ctx.db.prepare("INSERT INTO inventory VALUES(?,?,?)").run(owner, "IDOL-STL04", 2);
  await a("preset", preset);
  await a("preset", { ...preset, ids: ["bad"] }, 400);
  await b("preset", { owner, ...preset }, 403);
  assert.throws(() => ctx.db.exec("UPDATE inventory SET quantity=-1"));
  assert.throws(() => ctx.db.exec("UPDATE profiles SET balance=-1"));
  await a("logout");
  await a("login", credentials);
  const me = await a("me"),
    other = await b("me", { owner });
  assert.deepEqual(me.presets, [preset]);
  assert.equal(me.nickname, "졸린 아르냥");
  assert.equal(me.inventory[0].quantity, 2);
  assert.deepEqual(other.inventory, []);
  assert.deepEqual(other.presets, []);
  await a("balance", { balance: 100 }, 404);
});
test("one live board, authoritative flips, exactly once settlement", async (t) => {
  let time = 100000;
  const ctx = await setup(t, () => time),
    a = await account(ctx, credentials.email),
    b = await account(ctx, "b@example.org");
  const [one, two] = await Promise.all([a("start"), a("start")]);
  assert.equal(one.id, two.id);
  assert.equal(one.board, undefined);
  assert.equal(one.assets.length, 12);
  const id = one.id;
  await b("state", { id }, 409);
  await a("flip", { id, version: 0, index: 0 }, 400);
  let g = await a("ready", { id, version: 0 });
  assert.equal(g.remaining, 20000);
  assert.equal(g.preview, 10000);
  time += 10000;
  await a("ready", { id, version: 0 }, 409);
  const board = JSON.parse(ctx.db.prepare("SELECT state FROM games").get().state).board;
  const flip = async (index) => {
    time += 100;
    g = await a("flip", { id, index, version: g.version, score: 99999 });
  };
  await flip(0);
  assert.equal(g.faces.length, 1);
  await a("flip", { id, index: 1, version: g.version }, 429);
  await flip(board.lastIndexOf(board[0]));
  assert.equal(g.count, 1);
  await a("flip", { id, index: 0, version: g.version }, 400);
  for (const key of new Set(board.slice().filter((x) => x !== board[0]))) {
    await flip(board.indexOf(key));
    await flip(board.lastIndexOf(key));
  }
  assert.ok(g.done);
  assert.equal(g.balance, 500);
  await Promise.all([a("state", { id }), a("flip", { id, index: 0 }), a("state", { id })]);
  await a("logout");
  await a("login", credentials);
  assert.equal((await a("me")).balance, 500);
  assert.equal((await a("me")).history.length, 1);
  assert.deepEqual((await a("me")).inventory, []);
  assert.equal((await b("me")).balance, 0);
  const fresh = await a("start");
  await a("state", { id }, 409);
  await a("ready", { id: fresh.id, version: 0 });
  time += 10000;
  time += 20000;
  const end = await a("flip", { id: fresh.id, version: 1, index: 0, score: 10000 });
  assert.equal(end.total, 0);
  assert.ok(end.done);
});
test("disconnected game settles from server clock", async (t) => {
  let time = 1;
  const ctx = await setup(t, () => time),
    a = await account(ctx, credentials.email);
  const { id } = await a("start");
  await a("ready", { id, version: 0 });
  time += 10000;
  const board = JSON.parse(ctx.db.prepare("SELECT state FROM games").get().state).board;
  await a("flip", { id, version: 1, index: 0 });
  time += 100;
  await a("flip", { id, version: 2, index: board.lastIndexOf(board[0]) });
  time += 20000;
  await new Promise((resolve) => setTimeout(resolve, 1200));
  assert.equal(ctx.db.prepare("SELECT balance FROM profiles").get().balance, 30);
  assert.equal((await a("state", { id })).balance, 30);
});
test("internal changes reject unknown cards, overdrafts and reused ledger sources atomically", async (t) => {
  const ctx = await setup(t),
    a = await account(ctx, credentials.email),
    uid = (await a("me")).id;
  const store = require("../server/players.cjs").createPlayers(ctx.db, new Map([["IDOL-STL04", {}]]));
  store.changeCard(uid, "IDOL-STL04", 1);
  assert.throws(() => store.changeCard(uid, "unknown", 1));
  assert.throws(() => store.changeCard(uid, "IDOL-STL04", -2));
  store.changeCurrency(uid, "test-gain", 50);
  assert.throws(() => store.changeCurrency(uid, "test-gain", 50));
  assert.throws(() => store.changeCurrency(uid, "invalid", -51));
  store.changeCurrency(uid, "test-spend", -10);
  const me = await a("me");
  assert.equal(me.balance, 40);
  assert.equal(me.history.length, 2);
  assert.equal(me.inventory[0].quantity, 1);
});
test("disk restart and rollback of an interrupted settlement", async (t) => {
  const { mkdtempSync, rmSync } = require("node:fs");
  const dir = mkdtempSync(require("node:path").join(require("node:os").tmpdir(), "player-"));
  const config = {
    origin,
    file: dir + "/test.sqlite",
    secret: require("node:crypto").randomBytes(32).toString("hex"),
    deliver: async () => {},
  };
  let auth = await createAuth(config);
  t.after(() => {
    auth.db.close();
    rmSync(dir, { recursive: true, force: true });
  });
  let time = 100;
  const cards = new Map(Array.from({ length: 15 }, (_, i) => [String(i), {}]));
  const open = () => require("../server/players.cjs").createPlayers(auth.db, cards, () => time);
  let store = open();
  const user = (
    await require("better-auth")
      .betterAuth({
        database: auth.db,
        secret: config.secret,
        baseURL: origin,
        emailAndPassword: { enabled: true },
      })
      .api.signUpEmail({ body: { ...credentials, name: "Test" } })
  ).user;
  const call = (op, data) => store.handle(user, op, { owner: user.id, ...data });
  const { id } = call("start");
  call("ready", { id, version: 0 });
  time += 10000;
  const board = JSON.parse(auth.db.prepare("SELECT state FROM games").get().state).board;
  call("flip", { id, index: 0, version: 1 });
  time += 100;
  call("flip", { id, index: board.lastIndexOf(board[0]), version: 2 });
  auth.db.close();
  time += 20000;
  auth = await createAuth(config);
  store = open();
  auth.db.exec(
    "CREATE TRIGGER fail_save BEFORE UPDATE ON games BEGIN SELECT RAISE(ABORT,'simulated failure'); END",
  );
  assert.throws(() => store.sweep(), /simulated failure/);
  assert.equal(auth.db.prepare("SELECT count(*) AS n FROM ledger").get().n, 0);
  assert.equal(auth.db.prepare("SELECT balance FROM profiles").get().balance, 0);
  auth.db.exec("DROP TRIGGER fail_save");
  store.sweep();
  store.sweep();
  assert.equal(call("me").balance, 30);
  assert.equal(call("me").history.length, 1);
});

test("code-only administrator without mail, independent session, no email recovery", async (t) => {
  const adminCode = require("node:crypto").randomBytes(18).toString("hex");
  const ctx = await setup(t, undefined, { adminCode, deliver: undefined });
  const a = ctx.client(),
    b = ctx.client();
  await a("signup", credentials, 503);
  await a("admin", { code: "wrong" }, 400);
  await a("me", {}, 401);
  await a("admin", { code: adminCode });
  const me = await a("me");
  assert.equal(me.admin.players, 0);
  assert.equal(me.email, undefined);
  assert.ok((await a("start", { owner: me.id })).id);
  await b("me", {}, 401);
  const { email } = ctx.db.prepare("SELECT email FROM user").get();
  await b("forgot", { email }, 400);
  await a("logout");
  await a("me", {}, 401);
  await a("admin", { code: adminCode });
  assert.equal((await a("me")).id, me.id);
  await a("logout");
  for (let i = 0; i < 2; i++) await b("admin", { code: "bad" }, 400);
  await b("admin", { code: adminCode }, 429);
});
test("admin disabled by default and all official fan names accepted", async (t) => {
  const ctx = await setup(t),
    a = await account(ctx, credentials.email);
  await a("admin", { code: "not-configured" }, 400);
  const { admin, words } = await a("me", { isAdmin: true });
  assert.equal(admin, null);
  assert.equal(words.nouns.length, 14);
  for (const noun of words.nouns) {
    const result = await a("nickname", { adjective: "졸린", noun });
    assert.equal(result.nickname, "졸린 " + noun);
  }
  await a("nickname", { adjective: "졸린", noun: "임의" }, 400);
});

test("HTTPS proxy uses secure admin cookie and revokes access after restart", async (t) => {
  const { mkdtempSync, rmSync } = require("node:fs");
  const dir = mkdtempSync(require("node:path").join(require("node:os").tmpdir(), "stage-"));
  const random = () => require("node:crypto").randomBytes(24).toString("hex");
  const origin = "https://example.onrender.com";
  const config = { origin, secret: random(), file: dir + "/test.sqlite", adminCode: random() };
  let auth = await createAuth(config);
  t.after(() => {
    auth.db.close();
    rmSync(dir, { recursive: true, force: true });
  });
  const req = {
    headers: { "content-type": "application/json", origin, "x-forwarded-proto": "https" },
    socket: { remoteAddress: "127.0.0.1" },
    method: "POST",
  };
  let cookies;
  const res = {
    setHeader: (_, values) => {
      cookies = values;
    },
  };
  const login = (code) => auth.handle(req, res, "admin", { code });
  await login(config.adminCode);
  assert.ok(cookies.some((c) => /HttpOnly/i.test(c) && /Secure/i.test(c)));
  req.headers.cookie = cookies.map((c) => c.split(";")[0]).join("; ");
  const me = () => auth.handle(req, res, "me", {});
  const id = (await me()).user.id;
  const { expiresAt, createdAt } = auth.db
    .prepare("SELECT expiresAt,createdAt FROM session WHERE userId=?")
    .get(id);
  const ttl = Date.parse(expiresAt) - Date.parse(createdAt);
  assert.ok(Math.abs(ttl - 1800000) < 2000);
  auth.db.close();
  const replacement = random();
  auth = await createAuth({ ...config, adminCode: replacement });
  await assert.rejects(me(), /login_required/);
  await assert.rejects(login(config.adminCode), /invalid_code/);
  await login(replacement);
  req.headers.cookie = cookies.map((c) => c.split(";")[0]).join("; ");
  assert.equal((await me()).user.id, id);
});

test("administrator login throttles the sixth attempt per IP", async (t) => {
  const ctx = await setup(t, undefined, { adminCode: require("node:crypto").randomBytes(18).toString("hex") });
  const client = ctx.client();
  for (let i = 0; i < 5; i++) await client("admin", { code: "wrong" }, 400);
  await client("admin", { code: "wrong" }, 429);
});

test("account security requires a password, revokes sessions and removes only the owner's data", async t => {
  const ctx = await setup(t);
  const a = await account(ctx, credentials.email);
  const b = await account(ctx, "other@example.org");
  const other = ctx.client();
  await other("login", credentials);
  const me = await a("me");
  assert.equal(new Set(me.words.adjectives).size, 30);
  const password = credentials.password, newPassword = "different-long-password";
  await a("change-password", { password: "invalid-password", newPassword }, 400);
  await a("change-password", { password, newPassword });
  await other("me", {}, 401);
  await other("login", credentials, 400);
  await other("login", { ...credentials, password: newPassword });
  await a("start");
  ctx.db.prepare("INSERT INTO inventory VALUES(?,?,?)").run(me.id, "IDOL-STL04", 1);
  await a("preset", { slot: 0, name: "테스트", ids: ["IDOL-STL04"] });
  ctx.db.prepare("INSERT INTO ledger VALUES(?,?,?,?)").run("test", me.id, 1, 0);
  await a("starter", {choice:"rin"});
  assert.equal((await a("presets")).presets.find(p=>p.slot===0).name, "테스트");
  const del = { password: newPassword, confirm: "삭제" };
  await b("delete-account", { ...del, owner: me.id }, 403);
  await a("delete-account", { ...del, password: "" }, 400);
  await a("delete-account", { ...del, password }, 400);
  await a("delete-account", del);
  await other("me", {}, 401);
  for (const table of ["profiles","games","inventory","ledger","presets","starter_grants"])
    assert.equal(ctx.db.prepare("SELECT 1 FROM " + table + " WHERE uid=?").get(me.id), undefined);
  assert.equal(ctx.db.prepare("SELECT 1 FROM user WHERE id=?").get(me.id), undefined);
  assert.ok((await b("me")).id);
});

test("one starter per account, quantities and ownership at both match entrances", async t => {
  const ctx = await setup(t);
  const a = await account(ctx, credentials.email), b = await account(ctx, "rin@example.org");
  const owner = (await a("me")).id;
  await b("starter", {owner, choice:"tabi"}, 403);
  await a("starter", {choice:"other"}, 400);
  await a("preset", {slot:0,name:"original",ids:[]});
  await a("preset", {slot:1,name:"fake",ids:["IDOL-STL04"]},403);
  await Promise.all([a("starter", {choice:"tabi"}), a("starter", {choice:"tabi"},409)]);
  await b("starter", {choice:"rin"});
  const first = await a("presets"), second = await b("presets");
  assert.equal(first.presets.find(p=>p.slot===0).name,"original");
  assert.equal(first.starterIds[0],"IDOL-STL04");
  assert.equal(second.starterIds[0],"IDOL-STL10");
  for(const data of [first,second]){
    assert.equal(data.starterIds.length,50);
    assert.deepEqual(data.presets.find(p=>p.ids.length).ids,data.starterIds);
    assert.deepEqual(Object.fromEntries(data.inventory.map(x=>[x.card,x.quantity])),require("../server/starters.json")[data.starter]);
  }
  await a("logout");
  await a("login",credentials);
  await a("starter",{choice:"rin"},409);
  const excess = first.starterIds.slice();
  excess[excess.indexOf("CHTR-STR001")]="CHTR-STR003";
  await a("preset",{slot:2,name:"over",ids:excess},403);
  await a("preset",{slot:2,name:"valid",ids:first.starterIds});
  await ctx.client()("/api/matches",{deck:first.starterIds},401);
  await a("/api/matches",{deck:excess},403);
  const room = await a("/api/matches",{deck:first.starterIds},201);
  const join="/api/matches/"+room.state.matchId+"/join";
  await b(join,{deck:first.starterIds},403);
  await b(join,{deck:second.starterIds});
});
test("failed starter inventory write rolls back the grant and cards", async t => {
  const ctx=await setup(t), a=await account(ctx,credentials.email);
  ctx.db.exec("CREATE TRIGGER stop_insert BEFORE INSERT ON inventory WHEN NEW.card='BRST-STL001' BEGIN SELECT RAISE(ABORT,'simulated'); END");
  await a("starter",{choice:"tabi"},500);
  const me=await a("me");
  assert.equal(me.starter,null);
  assert.deepEqual(me.inventory,[]);
  assert.deepEqual(me.presets,[]);
  ctx.db.exec("DROP TRIGGER stop_insert");
  await a("starter",{choice:"rin"});
});
