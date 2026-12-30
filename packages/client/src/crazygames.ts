/**
 * Safe wrapper for CrazyGames SDK v3.
 * Works cleanly on CrazyGames portal and acts as a zero-error no-op locally.
 */

interface CrazyGamesSDK {
  init?: () => Promise<void>;
  game?: {
    gameplayStart?: () => void;
    gameplayStop?: () => void;
    happytime?: () => void;
  };
  user?: {
    getUser?: () => Promise<{ username?: string } | null>;
  };
}

declare global {
  interface Window {
    CrazyGames?: {
      SDK?: CrazyGamesSDK;
    };
  }
}

class CrazyGamesBridge {
  private ready = false;

  public async init(): Promise<void> {
    const sdk = window.CrazyGames?.SDK;
    if (!sdk?.init) return;
    try {
      await sdk.init();
      this.ready = true;
    } catch {
      this.ready = false;
    }
  }

  public gameplayStart(): void {
    if (!this.ready) return;
    try {
      window.CrazyGames?.SDK?.game?.gameplayStart?.();
    } catch {
      // no-op
    }
  }

  public gameplayStop(): void {
    if (!this.ready) return;
    try {
      window.CrazyGames?.SDK?.game?.gameplayStop?.();
    } catch {
      // no-op
    }
  }

  public happyTime(): void {
    if (!this.ready) return;
    try {
      window.CrazyGames?.SDK?.game?.happytime?.();
    } catch {
      // no-op
    }
  }

  public async getDisplayName(): Promise<string | null> {
    if (!this.ready) return null;
    try {
      const user = await window.CrazyGames?.SDK?.user?.getUser?.();
      return user?.username ?? null;
    } catch {
      return null;
    }
  }
}

export const crazyGames = new CrazyGamesBridge();
