const session = require("express-session");

const TABLE_NAME = "app_sessions";

// Small PostgreSQL-backed express-session store. The browser only receives the
// signed session ID; the session contents remain in PostgreSQL.
class PostgresSessionStore extends session.Store {
  constructor(db) {
    super();
    this.db = db;
    this.lastCleanupAt = 0;
  }

  sessions() {
    return this.db(TABLE_NAME).withSchema("public");
  }

  expiryFor(sess) {
    const expires = sess?.cookie?.expires;
    return expires ? new Date(expires) : new Date(Date.now() + 8 * 60 * 60 * 1000);
  }

  run(callback, operation) {
    Promise.resolve()
      .then(operation)
      .then(result => callback(null, result), error => callback(error));
  }

  get(sid, callback) {
    this.run(callback, async () => {
      const row = await this.sessions()
        .where({ sid })
        .where("expire", ">", new Date())
        .first("sess");
      return row?.sess ?? null;
    });
  }

  set(sid, sess, callback) {
    this.run(callback, async () => {
      await this.sessions()
        .insert({ sid, sess: JSON.stringify(sess), expire: this.expiryFor(sess) })
        .onConflict("sid")
        .merge({ sess: JSON.stringify(sess), expire: this.expiryFor(sess) });

      // Opportunistically prune expired sessions without creating a timer that
      // can keep a command-line process alive.
      if (Date.now() - this.lastCleanupAt > 10 * 60 * 1000) {
        this.lastCleanupAt = Date.now();
        await this.sessions().where("expire", "<=", new Date()).del().catch(() => {});
      }
    });
  }

  touch(sid, sess, callback) {
    this.run(callback, () => this.sessions()
      .where({ sid })
      .update({ expire: this.expiryFor(sess) }));
  }

  destroy(sid, callback) {
    this.run(callback, () => this.sessions().where({ sid }).del());
  }
}

module.exports = PostgresSessionStore;
