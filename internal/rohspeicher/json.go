package rohspeicher

import "bytes"

// schnitteJSON schneidet vor und hinter jedem Element der Listen, die unter den genannten
// Schlüsseln stehen ("vehicles":[...]). Die Suche ist byteweise und tolerant: Unpassende Treffer
// oder kaputtes JSON führen zu weniger Schnitten, nie zu einer Lücke.
func schnitteJSON(b []byte, namen []string) []int {
	var s []int
	for _, name := range namen {
		muster := []byte(`"` + name + `"`)
		for i := 0; ; {
			j := bytes.Index(b[i:], muster)
			if j < 0 {
				break
			}
			pos := ueberspringeLeer(b, i+j+len(muster))
			i += j + len(muster)
			if pos >= len(b) || b[pos] != ':' {
				continue
			}
			pos = ueberspringeLeer(b, pos+1)
			if pos >= len(b) || b[pos] != '[' {
				continue
			}
			pos++
			for {
				pos = ueberspringeLeer(b, pos)
				if pos >= len(b) || b[pos] == ']' {
					break
				}
				ende := jsonWertEnde(b, pos)
				if ende <= pos {
					break
				}
				s = append(s, pos, ende)
				pos = ueberspringeLeer(b, ende)
				if pos >= len(b) || b[pos] != ',' {
					break
				}
				pos++
			}
			i = max(i, pos)
		}
	}
	return s
}

func ueberspringeLeer(b []byte, pos int) int {
	for pos < len(b) && (b[pos] == ' ' || b[pos] == '\n' || b[pos] == '\r' || b[pos] == '\t') {
		pos++
	}
	return pos
}

// jsonWertEnde liefert die Position hinter dem JSON-Wert ab pos, oder pos, wenn er nicht endet.
func jsonWertEnde(b []byte, pos int) int {
	switch b[pos] {
	case '"':
		return stringEnde(b, pos)
	case '{', '[':
		tiefe := 0
		for i := pos; i < len(b); i++ {
			switch b[i] {
			case '"':
				e := stringEnde(b, i)
				if e <= i {
					return pos
				}
				i = e - 1
			case '{', '[':
				tiefe++
			case '}', ']':
				tiefe--
				if tiefe == 0 {
					return i + 1
				}
			}
		}
		return pos
	default:
		i := pos
		for i < len(b) && b[i] != ',' && b[i] != ']' && b[i] != '}' && b[i] != ' ' && b[i] != '\n' && b[i] != '\r' && b[i] != '\t' {
			i++
		}
		return i
	}
}

// stringEnde liefert die Position hinter dem JSON-String ab pos (b[pos] == '"'), oder pos.
func stringEnde(b []byte, pos int) int {
	for i := pos + 1; i < len(b); i++ {
		switch b[i] {
		case '\\':
			i++
		case '"':
			return i + 1
		}
	}
	return pos
}
