declare const __SOLVER_WORKER_SOURCE__: string;

declare module "*.wav" {
  const dataUrl: string;
  export default dataUrl;
}

declare module "*.ogg" {
  const dataUrl: string;
  export default dataUrl;
}
