declare module 'sse-channel' {
  export default class SSEChannel {
    constructor(options?: { cors?: { origins: string[] } });
    addClient(req: any, res: any): void;
    removeClient(req: any): void;
    send(event: string, data: any): void;
    close(): void;
    on(event: 'close', listener: () => void): this;
    on(event: 'error', listener: (err: Error) => void): this;
  }
}