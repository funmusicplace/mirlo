declare module "wawoff2/decompress" {
  function decompress(buffer: Uint8Array): Promise<Uint8Array>;
  export = decompress;
}
