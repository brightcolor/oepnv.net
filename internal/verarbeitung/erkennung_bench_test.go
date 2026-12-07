package verarbeitung

import (
	"testing"
	"time"
)

func TestFingerabdruckUnterscheidet(t *testing.T) {
	jetzt := time.Now()
	var nichts *int32
	faelle := [][]any{
		{"a", "b"}, {"ab", ""}, {"a", "b", nichts}, {"a", "b", zeiger(int32(0))}, {&jetzt}, {(*time.Time)(nil)},
		{uint8(1)}, {uint8(2)}, {[]string{"x", "y"}}, {[]string{"xy"}}, {zeiger(1.5)}, {zeiger(2.5)},
	}
	gesehen := map[uint64]int{}
	for i, f := range faelle {
		fa := fingerabdruck(f...)
		if j, ok := gesehen[fa]; ok {
			t.Errorf("Fall %d und %d haben denselben Fingerabdruck", j, i)
		}
		gesehen[fa] = i
		if fingerabdruck(f...) != fa {
			t.Errorf("Fall %d nicht stabil", i)
		}
	}
}

func BenchmarkFingerabdruck(b *testing.B) {
	an := zeiger(time.Now())
	ver := zeiger(int32(120))
	for b.Loop() {
		fingerabdruck("de:12345:1", an, ver, (*time.Time)(nil), (*int32)(nil), uint8(0), uint8(0))
	}
}
