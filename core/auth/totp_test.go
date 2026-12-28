package auth

import (
	"time"

	. "github.com/onsi/ginkgo/v2"
	. "github.com/onsi/gomega"
)

var _ = Describe("TOTP and recovery codes", func() {
	It("generates valid Base32 secrets and otpauth URIs", func() {
		secret, err := GenerateTOTPSecret()
		Expect(err).NotTo(HaveOccurred())
		Expect(secret).To(MatchRegexp("^[A-Z2-7]{32}$"))

		uri := BuildTOTPURI("alice@example.org", secret)
		Expect(uri).To(HavePrefix("otpauth://totp/Ocarine:alice@example.org?"))
		Expect(uri).To(ContainSubstring("secret=" + secret))
		Expect(uri).To(ContainSubstring("issuer=Ocarine"))
	})

	It("verifies codes within one step and rejects replayed steps", func() {
		secret := base32NoPad.EncodeToString([]byte("Hello!\xde\xad\xbe\xef"))
		now := time.Unix(1700000000, 0).UTC()
		step := now.Unix() / TOTPPeriodSeconds
		code, err := computeTOTP(secret, step)
		Expect(err).NotTo(HaveOccurred())

		matched, ok := VerifyTOTP(secret, code, now, 0)
		Expect(ok).To(BeTrue())
		Expect(matched).To(Equal(step))

		// Replaying the same step must fail.
		_, ok = VerifyTOTP(secret, code, now, matched)
		Expect(ok).To(BeFalse())

		// Adjacent step within skew is accepted when strictly newer than lastStep.
		prevCode, err := computeTOTP(secret, step-1)
		Expect(err).NotTo(HaveOccurred())
		matchedPrev, ok := VerifyTOTP(secret, prevCode, now, 0)
		Expect(ok).To(BeTrue())
		Expect(matchedPrev).To(Equal(step - 1))

		// Distant step outside ±1 must fail.
		oldCode, err := computeTOTP(secret, step-3)
		Expect(err).NotTo(HaveOccurred())
		_, ok = VerifyTOTP(secret, oldCode, now, 0)
		Expect(ok).To(BeFalse())
	})

	It("generates formatted recovery codes and stores only digests", func() {
		plain, hashed, err := GenerateRecoveryCodes()
		Expect(err).NotTo(HaveOccurred())
		Expect(plain).To(HaveLen(RecoveryCodeCount))
		Expect(hashed).To(HaveLen(RecoveryCodeCount))

		Expect(plain).To(HaveEach(MatchRegexp("^[A-Z2-9]{5}-[A-Z2-9]{5}$")))
		Expect(hashed).To(HaveEach(MatchRegexp("^[0-9a-f]{64}$")))
	})
})
