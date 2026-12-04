import { Capacitor, registerPlugin } from "@capacitor/core";

export interface NativeAdsPlugin {
  showNativeAd(options: { adUnitId: string }): Promise<void>;
  setAdRect(options: { x: number; y: number; width: number; height: number }): Promise<void>;
  hideNativeAd(): Promise<void>;
}

const NativeAds = registerPlugin<NativeAdsPlugin>("NativeAds");

// Real 'Driver Saathi Native Video' AdMob native unit.
export const NATIVE_AD_UNIT_ID = "ca-app-pub-1994214977986364/8263891910";

// Image-only native unit for the Home banner slot (Muse created it 2026-12-04;
// ad unit IDs are not secrets). Keeps the Home slot free of video, which
// needs a MediaView the banner layout does not have.
export const NATIVE_AD_UNIT_ID_IMAGE = "ca-app-pub-1994214977986364/8933078937";

export function isNativeAdsAvailable(): boolean {
  return Capacitor.getPlatform() === "android" && Capacitor.isPluginAvailable("NativeAds");
}

export async function showNativeAd(adUnitId: string = NATIVE_AD_UNIT_ID): Promise<void> {
  try {
    await NativeAds.showNativeAd({ adUnitId });
  } catch {
    // Ad failed to show; nothing to clean up.
  }
}

export async function setNativeAdRect(rect: { x: number; y: number; width: number; height: number }): Promise<void> {
  try {
    await NativeAds.setAdRect(rect);
  } catch {
    // Ad rect update failed; nothing to clean up.
  }
}

export async function hideNativeAd(): Promise<void> {
  try {
    await NativeAds.hideNativeAd();
  } catch {
    // Already gone; nothing to clean up.
  }
}
