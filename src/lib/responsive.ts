import { useWindowDimensions } from "react-native";

/** Responsive layout for phones, iPhone Duo (folded/unfolded), tablets, landscape. */
export function useLayout() {
  const { width, height } = useWindowDimensions();
  const wide = width >= 760;          // Duo unfolded / tablet / landscape phone
  const columns = width >= 760 ? 2 : 1;
  return {
    width, height, wide, columns,
    isLandscape: width > height,
    // Centered content column so text/cards don't stretch edge-to-edge wide.
    contentMaxWidth: wide ? 1120 : undefined,
    formMaxWidth: 820,
    pagePadding: wide ? 28 : 20,
  };
}
export const TOUCH_MIN = 44; // Apple HIG / Material minimum touch target
