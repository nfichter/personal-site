// Network Quality Monitoring
export type NetworkQuality = 'good' | 'fair' | 'poor';

export class NetworkQualityMonitor {
  private pingHistory: number[] = [];
  private lastPingTime: number = 0;
  private pendingPings: Map<number, number> = new Map(); // timestamp -> sent time
  private missedPongs: number = 0;
  private totalPings: number = 0;
  private readonly MAX_HISTORY = 10;
  private readonly PING_INTERVAL = 1000; // Send ping every second
  private pingIntervalId: number | null = null;

  // Latency thresholds (in milliseconds)
  private readonly GOOD_THRESHOLD = 100;
  private readonly FAIR_THRESHOLD = 200;

  constructor() {
    // Start periodic ping sending
    this.startPinging();
  }

  startPinging(): void {
    if (this.pingIntervalId !== null) return;

    this.pingIntervalId = window.setInterval(() => {
      this.sendPing();
    }, this.PING_INTERVAL);
  }

  stopPinging(): void {
    if (this.pingIntervalId !== null) {
      clearInterval(this.pingIntervalId);
      this.pingIntervalId = null;
    }
  }

  sendPing(): number {
    const timestamp = Date.now();
    this.lastPingTime = timestamp;
    this.pendingPings.set(timestamp, timestamp);
    this.totalPings++;

    // Return timestamp so caller can send it
    return timestamp;
  }

  receivePong(timestamp: number): void {
    const sentTime = this.pendingPings.get(timestamp);
    if (!sentTime) {
      // Pong for a ping we didn't send (or already processed)
      return;
    }

    this.pendingPings.delete(timestamp);
    const rtt = Date.now() - sentTime;

    // Add to history
    this.pingHistory.push(rtt);
    if (this.pingHistory.length > this.MAX_HISTORY) {
      this.pingHistory.shift();
    }
  }

  getAverageLatency(): number {
    if (this.pingHistory.length === 0) return 0;
    const sum = this.pingHistory.reduce((a, b) => a + b, 0);
    return Math.round(sum / this.pingHistory.length);
  }

  getQuality(): NetworkQuality {
    const avgLatency = this.getAverageLatency();
    if (avgLatency === 0) return 'good'; // No data yet

    if (avgLatency < this.GOOD_THRESHOLD) {
      return 'good';
    } else if (avgLatency < this.FAIR_THRESHOLD) {
      return 'fair';
    } else {
      return 'poor';
    }
  }

  getPacketLoss(): number {
    if (this.totalPings === 0) return 0;

    // Check for stale pings (older than 2 seconds)
    const now = Date.now();
    let stalePings = 0;
    for (const [timestamp, sentTime] of this.pendingPings) {
      if (now - sentTime > 2000) {
        stalePings++;
        this.pendingPings.delete(timestamp);
        this.missedPongs++;
      }
    }

    // Calculate packet loss percentage
    const totalMissed = this.missedPongs;
    const recentTotal = Math.min(this.totalPings, this.MAX_HISTORY * 2);
    return recentTotal > 0 ? Math.round((totalMissed / recentTotal) * 100) : 0;
  }

  getLastPingTime(): number {
    return this.lastPingTime;
  }

  reset(): void {
    this.pingHistory = [];
    this.pendingPings.clear();
    this.missedPongs = 0;
    this.totalPings = 0;
    this.lastPingTime = 0;
  }
}

