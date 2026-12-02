const session = require("express-session");

const TABLE_NAME = "app_sessions";

// Small PostgreSQL-backed express-session store. The browser only receives the
// signed session ID; the session contents remain in PostgreSQL.
class PostgresSessionStore extends session.Store {
  constructor(db) {
    super();
    this.db = db;
    this.tableReady = null;
    this.lastCleanupAt = 0;
  }

  ensureTable() {
    if (!this.tableReady) {
      this.tableReady = (async () => {
        await this.db.raw(`
          CREATE TABLE IF NOT EXISTS ${TABLE_NAME} (
            sid VARCHAR(255) PRIMARY KEY,
            sess JSONB NOT NULL,
            expire TIMESTAMPTZ NOT NULL
          )
        `);
        await this.db.raw(`
          CREATE INDEX IF NOT EXISTS ${TABLE_NAME}_expire_idx
          ON ${TABLE_NAME} (expire)
        `);
      })().catch(error => {
        this.tableReady = null;
        throw error;
      });
    }
    return this.tableReady;
  }

  expiryFor(sess) {
    const expires = sess?.cookie?.expires;
    return expires ? new Date(expires) : new Date(Date.now() + 8 * 60 * 60 * 1000);
  }

  run(callback, operation) {
    this.ensureTable()
      .then(operation)
      .then(result => callback(null, result))
      .catch(callback);
  }

  get(sid, callback) {
    this.run(callback, async () => {
      const row = await this.db(TABLE_NAME)
        .where({ sid })
        .where("expire", ">", new Date())
        .first("sess");
      return row?.sess ?? null;
    });
  }

  set(sid, sess, callback) {
    this.run(callback, async () => {
      await this.db(TABLE_NAME)
        .insert({ sid, sess: JSON.stringify(sess), expire: this.expiryFor(sess) })
        .onConflict("sid")
        .merge({ sess: JSON.stringify(sess), expire: this.expiryFor(sess) });

      // Opportunistically prune expired sessions without creating a timer that
      // can keep a command-line process alive.
      if (Date.now() - this.lastCleanupAt > 10 * 60 * 1000) {
        this.lastCleanupAt = Date.now();
        await this.db(TABLE_NAME).where("expire", "<=", new Date()).del().catch(() => {});
      }
    });
  }

  touch(sid, sess, callback) {
    this.run(callback, () => this.db(TABLE_NAME)
      .where({ sid })
      .update({ expire: this.expiryFor(sess) }));
  }

  destroy(sid, callback) {
    this.run(callback, () => this.db(TABLE_NAME).where({ sid }).del());
  }
}

module.exports = PostgresSessionStore;
