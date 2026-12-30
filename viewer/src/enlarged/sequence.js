export function neighbour(index, direction, length, wraparound) {
	if (length < 2) return null;
	const target = index + direction;
	if (target >= 0 && target < length) return target;
	return wraparound ? (target + length) % length : null;
}
