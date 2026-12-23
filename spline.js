// Closed cubic spline through every point, with evenly spaced knots: the same curve as Fiji's "Fit Spline".
function closedSpline(points) {
  const n = points.length, at = (a, i) => a[(i + n) % n];
  if (n < 3) return null;
  const slopes = k => {                       // solves D[i-1] + 4 D[i] + D[i+1] = 3 (P[i+1] - P[i-1])
    const p = points.map(q => q[k]), d = new Array(n).fill(0);
    for (let pass = 0; pass < 60; pass++)
      for (let i = 0; i < n; i++) d[i] = (3 * (at(p, i + 1) - at(p, i - 1)) - at(d, i - 1) - at(d, i + 1)) / 4;
    return d;
  };
  const dx = slopes(0), dy = slopes(1);
  return points.map((p, i) => {               // one Bezier segment per pair of points
    const q = at(points, i + 1);
    return [p, [p[0] + dx[i] / 3, p[1] + dy[i] / 3], [q[0] - at(dx, i + 1) / 3, q[1] - at(dy, i + 1) / 3], q];
  });
}
if (typeof module !== 'undefined') module.exports = { closedSpline };
