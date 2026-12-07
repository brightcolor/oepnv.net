package quellen

import (
	"encoding/json"
	"fmt"
	"strconv"
)

type stadaAntwort struct {
	Result []struct {
		EvaNumbers []struct {
			Number int  `json:"number"`
			IsMain bool `json:"isMain"`
		} `json:"evaNumbers"`
	} `json:"result"`
}

// LeseStada liefert die Haupt-EVA-Nummer jedes Bahnhofs aus einer StaDa-Antwort (/stations).
func LeseStada(b []byte) ([]string, error) {
	var a stadaAntwort
	if err := json.Unmarshal(b, &a); err != nil {
		return nil, fmt.Errorf("StaDa-Antwort ist kein lesbares JSON: %v. stada_url prüfen.", err)
	}
	var eva []string
	for _, r := range a.Result {
		for _, n := range r.EvaNumbers {
			if n.IsMain {
				eva = append(eva, strconv.Itoa(n.Number))
			}
		}
	}
	return eva, nil
}
