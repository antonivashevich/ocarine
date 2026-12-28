package auth

import (
	"crypto/hmac"
	"crypto/rand"
	"crypto/sha1"
	"crypto/subtle"
	"encoding/base32"
	"encoding/binary"
	"errors"
	"fmt"
	"net/url"
	"strconv"
	"strings"
	"time"

	"github.com/navidrome/navidrome/utils"
)

const (
	TOTPPeriodSeconds  = 30
	TOTPDigits         = 6
	TOTPIssuer         = "Ocarine"
	RecoveryCodeCount  = 8
	recoveryCodeLength = 10
)

var (
	base32NoPad          = base32.StdEncoding.WithPadding(base32.NoPadding)
	ErrInvalidTOTPSecret = errors.New("invalid TOTP secret")
)

func GenerateTOTPSecret() (string, error) {
	raw := make([]byte, 20)
	if _, err := rand.Read(raw); err != nil {
		return "", err
	}
	return base32NoPad.EncodeToString(raw), nil
}

func BuildTOTPURI(account, secret string) string {
	label := url.PathEscape(TOTPIssuer + ":" + account)
	q := url.Values{
		"secret":    {strings.ToUpper(strings.TrimSpace(secret))},
		"issuer":    {TOTPIssuer},
		"algorithm": {"SHA1"},
		"digits":    {strconv.Itoa(TOTPDigits)},
		"period":    {strconv.Itoa(TOTPPeriodSeconds)},
	}
	return fmt.Sprintf("otpauth://totp/%s?%s", label, q.Encode())
}

func computeTOTP(secret string, step int64) (string, error) {
	cleaned := strings.ToUpper(strings.ReplaceAll(strings.TrimSpace(secret), " ", ""))
	key, err := base32NoPad.DecodeString(cleaned)
	if err != nil || len(key) < 10 {
		return "", ErrInvalidTOTPSecret
	}
	var counter [8]byte
	binary.BigEndian.PutUint64(counter[:], uint64(step))
	mac := hmac.New(sha1.New, key)
	mac.Write(counter[:])
	sum := mac.Sum(nil)
	offset := sum[len(sum)-1] & 0x0f
	code := (uint32(sum[offset]&0x7f) << 24) |
		(uint32(sum[offset+1]) << 16) |
		(uint32(sum[offset+2]) << 8) |
		uint32(sum[offset+3])
	return fmt.Sprintf("%06d", code%1000000), nil
}

// VerifyTOTP checks code against the current, previous, and next time step and returns the matched step.
// Callers reject any matched step <= lastStep to block replays.
func VerifyTOTP(secret, code string, now time.Time, lastStep int64) (int64, bool) {
	normalized := strings.ReplaceAll(strings.TrimSpace(code), " ", "")
	if len(normalized) != TOTPDigits {
		return 0, false
	}
	currentStep := now.UTC().Unix() / TOTPPeriodSeconds
	for _, delta := range []int64{0, -1, 1} {
		step := currentStep + delta
		if step <= lastStep {
			continue
		}
		expected, err := computeTOTP(secret, step)
		if err != nil {
			return 0, false
		}
		if subtle.ConstantTimeCompare([]byte(normalized), []byte(expected)) == 1 {
			return step, true
		}
	}
	return 0, false
}

func GenerateRecoveryCodes() ([]string, []string, error) {
	const alphabet = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789"
	plain := make([]string, RecoveryCodeCount)
	hashed := make([]string, RecoveryCodeCount)
	buf := make([]byte, recoveryCodeLength)
	for i := range RecoveryCodeCount {
		if _, err := rand.Read(buf); err != nil {
			return nil, nil, err
		}
		var sb strings.Builder
		for j, b := range buf {
			if j == recoveryCodeLength/2 {
				sb.WriteByte('-')
			}
			sb.WriteByte(alphabet[int(b)%len(alphabet)])
		}
		code := sb.String()
		plain[i] = code
		hashed[i] = utils.HashRecoveryCode(code)
	}
	return plain, hashed, nil
}
