declare module "*.css";

declare module "*.css?raw" {
  const css: string;
  export default css;
}

declare module "*.png" {
  const src: string;
  export default src;
}

declare module "*.svg" {
  const src: string;
  export default src;
}
