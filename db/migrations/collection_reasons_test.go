package migrations

import (
	"database/sql"
	"os"

	_ "github.com/mattn/go-sqlite3"
	. "github.com/onsi/ginkgo/v2"
	. "github.com/onsi/gomega"
	"github.com/pressly/goose/v3"
)

var _ = Describe("Collection reasons migration", func() {
	It("preserves legacy personal_collection memberships as manual saves", func() {
		ctx := GinkgoT().Context()
		db, err := sql.Open("sqlite3", "file::memory:")
		Expect(err).ToNot(HaveOccurred())
		db.SetMaxOpenConns(1)
		DeferCleanup(func() { _ = db.Close() })

		goose.SetBaseFS(os.DirFS("."))
		DeferCleanup(func() { goose.SetBaseFS(nil) })
		Expect(goose.SetDialect("sqlite3")).To(Succeed())
		Expect(goose.UpToContext(ctx, db, ".", 20261223180000)).To(Succeed())

		_, err = db.ExecContext(ctx, `INSERT INTO user (id, user_name, name, password, is_admin, created_at, updated_at) VALUES ('u1', 'u1', 'User One', 'pw', 0, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP)`)
		Expect(err).ToNot(HaveOccurred())
		_, err = db.ExecContext(ctx, `INSERT INTO media_file (id, path, title, library_id) VALUES ('mf1', '/music/1.mp3', 'Track 1', 1)`)
		Expect(err).ToNot(HaveOccurred())
		_, err = db.ExecContext(ctx, `INSERT INTO personal_collection (user_id, media_file_id) VALUES ('u1', 'mf1')`)
		Expect(err).ToNot(HaveOccurred())

		Expect(goose.UpContext(ctx, db, ".")).To(Succeed())

		var reason, sourceID string
		err = db.QueryRowContext(ctx, `SELECT reason, source_id FROM personal_collection_reason WHERE user_id = 'u1' AND media_file_id = 'mf1'`).
			Scan(&reason, &sourceID)
		Expect(err).ToNot(HaveOccurred())
		Expect(reason).To(Equal("manual"))
		Expect(sourceID).To(Equal(""))
	})
})
