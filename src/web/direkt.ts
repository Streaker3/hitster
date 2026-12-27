/** Abkürzung im selben WLAN: Handy und großer Bildschirm sprechen direkt miteinander.
 *  Der Weg über den Spiele-Server bleibt immer offen und vermittelt den Aufbau. Alles geht über beide Wege,
 *  das Schnellere zählt. Kommt keine direkte Verbindung zustande, merkt davon niemand etwas. */
export const KANN_DIREKT = typeof RTCPeerConnection !== 'undefined';

/** Aufbau: v zählt die Versuche des Handys, sdp beschreibt ein Ende der Leitung */
export type Aufbau = { v: number; sdp: string };

const NETZ: RTCConfiguration = { iceServers: [{ urls: 'stun:stun.cloudflare.com:3478' }] };
/** So lange sucht ein Gerät seine eigenen Adressen. Die im WLAN findet es sofort. */
const SUCHE_MS = 1500;
/** Hängt die Leitung, stapelt sich hier nichts: Der andere Weg liefert ja auch */
const MAX_STAU = 200_000;

export class Direkt {
  private kanal: RTCDataChannel | null = null;
  private zu = false;

  private constructor(private pc: RTCPeerConnection, readonly v: number, private empfange: (roh: string) => void, private ende: () => void) {
    pc.onconnectionstatechange = () => { if (pc.connectionState === 'failed' || pc.connectionState === 'closed') this.verloren(); };
  }

  /** Das Handy ruft an */
  static rufeAn(v: number, schicke: (a: Aufbau) => void, empfange: (roh: string) => void, ende: () => void) {
    const d = new Direkt(new RTCPeerConnection(NETZ), v, empfange, ende);
    d.nutze(d.pc.createDataChannel('hipster'));
    void d.beschreibe(schicke);
    return d;
  }
  /** Der Bildschirm nimmt an */
  static nimmAn(a: Aufbau, schicke: (a: Aufbau) => void, empfange: (roh: string) => void) {
    const d = new Direkt(new RTCPeerConnection(NETZ), a.v, empfange, () => {});
    d.pc.ondatachannel = (e) => d.nutze(e.channel);
    void d.beschreibe(schicke, a.sdp);
    return d;
  }

  private nutze(kanal: RTCDataChannel) {
    this.kanal = kanal;
    kanal.onmessage = (e) => { if (!this.zu) this.empfange(String(e.data)); };
    kanal.onclose = () => this.verloren();
  }
  private async beschreibe(schicke: (a: Aufbau) => void, angebot?: string) {
    const { pc } = this;
    try {
      if (angebot) await pc.setRemoteDescription({ type: 'offer', sdp: angebot });
      await pc.setLocalDescription();
      if (pc.iceGatheringState !== 'complete')
        await new Promise<void>((ok) => {
          setTimeout(ok, SUCHE_MS);
          pc.onicegatheringstatechange = () => { if (pc.iceGatheringState === 'complete') ok(); };
        });
      if (!this.zu) schicke({ v: this.v, sdp: pc.localDescription!.sdp });
    } catch {
      this.verloren();
    }
  }
  /** Die Antwort des Bildschirms */
  nimm(a: Aufbau) {
    if (a.v !== this.v || this.zu || this.pc.signalingState !== 'have-local-offer') return;
    this.pc.setRemoteDescription({ type: 'answer', sdp: a.sdp }).catch(() => this.verloren());
  }

  get offen() { return !this.zu && this.kanal?.readyState === 'open'; }
  schicke(roh: string) {
    if (!this.offen || this.kanal!.bufferedAmount > MAX_STAU) return;
    try { this.kanal!.send(roh); } catch { /* der andere Weg liefert */ }
  }
  private verloren() {
    if (this.zu) return;
    this.schliesse();
    this.ende();
  }
  schliesse() {
    this.zu = true;
    this.pc.close();
  }
}
