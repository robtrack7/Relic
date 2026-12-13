// Next may normalise the URL hostname to localhost when serving a loopback IP.
// Check the browser's origin against the actual Host header including its port.
export function sameOrigin(req:Request){
  const url=new URL(req.url);
  return req.headers.get("origin")===url.protocol+"//"+(req.headers.get("host")??url.host);
}
