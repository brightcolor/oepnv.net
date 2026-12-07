package planer

import (
	"context"
	"time"
)

// Uhr liefert die Zeit und wartet. Tests ersetzen sie durch eine steuerbare Uhr.
type Uhr interface {
	Jetzt() time.Time
	Schlafe(ctx context.Context, d time.Duration) error
}

type EchteUhr struct{}

func (EchteUhr) Jetzt() time.Time { return time.Now().UTC() }

func (EchteUhr) Schlafe(ctx context.Context, d time.Duration) error {
	if d <= 0 {
		return ctx.Err()
	}
	t := time.NewTimer(d)
	defer t.Stop()
	select {
	case <-ctx.Done():
		return ctx.Err()
	case <-t.C:
		return nil
	}
}
