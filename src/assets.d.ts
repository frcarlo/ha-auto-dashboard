// Vite turns `?inline` imports of assets into data: URLs, so the bundle stays one file
declare module '*.woff2?inline' {
  const url: string
  export default url
}
declare module '*.webp?inline' {
  const src: string
  export default src
}
