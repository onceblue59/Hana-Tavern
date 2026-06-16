# Hana Tavern Assets

V2 runtime may load only:

- `v2-app.js`
- `v2-style.css`
- files under `v2/` if explicitly introduced later

`legacy/v1/` contains archived V1 frontend modules.
V2 runtime must not import or serve them as live client code.
