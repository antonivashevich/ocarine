package model_test

import (
	"github.com/navidrome/navidrome/model"
	. "github.com/onsi/ginkgo/v2"
	. "github.com/onsi/gomega"
)

var _ = Describe("Upload quotas", func() {
	It("computes default upload quotas per role and respects individual overrides", func() {
		Expect(model.DefaultUploadQuotaBytes(model.RoleOwner)).To(Equal(model.UploadQuotaUnlimited))
		Expect(model.DefaultUploadQuotaBytes(model.RoleAdmin)).To(Equal(model.UploadQuotaUnlimited))
		Expect(model.DefaultUploadQuotaBytes(model.RoleModerator)).To(Equal(500 * model.GiB))
		Expect(model.DefaultUploadQuotaBytes(model.RoleContributor)).To(Equal(50 * model.GiB))
		Expect(model.DefaultUploadQuotaBytes(model.RoleUser)).To(Equal(model.UploadQuotaDisabled))

		override := 10 * model.GiB
		u := model.User{Role: model.RoleUser, UploadQuotaBytes: &override}
		Expect(u.EffectiveUploadQuotaBytes()).To(Equal(override))
	})

})
