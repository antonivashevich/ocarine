package persistence

import (
	"time"

	. "github.com/onsi/ginkgo/v2"
	. "github.com/onsi/gomega"
)

var _ = Describe("Pulse pool selection", func() {
	It("interleaves seven familiar songs with three discoveries per ten at the default split", func() {
		familiar := []string{"1", "2", "3", "4", "5", "6", "7", "8", "9", "10"}
		discovery := []string{"a", "b", "c", "d", "e"}
		Expect(blendPulse(familiar, discovery, 70)[:10]).To(Equal([]string{"1", "a", "2", "3", "4", "b", "5", "6", "c", "7"}))
		Expect(blendPulse(nil, discovery, 70)).To(Equal(discovery))
		Expect(blendPulse(familiar, nil, 70)).To(Equal(familiar))
	})
})

var _ = Describe("Pulse calendar", func() {
	It("rolls over on local midnights, Mondays and month starts", func() {
		zone := time.FixedZone("local", 3*3600)
		sunday := time.Date(2026, 12, 27, 23, 59, 59, 0, zone)
		monday := sunday.Add(time.Second)
		for _, mode := range []string{"daily", "morning", "evening", "focus", "workout", "repeats"} {
			Expect(pulsePeriod(mode, sunday)).To(Equal(sunday.Add(-24*time.Hour + time.Second).Unix()))
			Expect(pulsePeriod(mode, monday)).To(Equal(monday.Unix()))
		}
		for _, mode := range []string{"discovery", "hidden", "new", "nostalgia"} {
			Expect(pulsePeriod(mode, sunday)).To(Equal(monday.AddDate(0, 0, -7).Unix()))
			Expect(pulsePeriod(mode, monday)).To(Equal(monday.Unix()))
		}
		Expect(pulsePeriod("monthly", monday)).To(Equal(time.Date(2026, 12, 1, 0, 0, 0, 0, zone).Unix()))
		Expect(pulsePeriod("pulse", monday)).To(BeZero())
	})
})
