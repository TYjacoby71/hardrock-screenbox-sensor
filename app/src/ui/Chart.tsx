import React from 'react';
import { View, type StyleProp, type ViewStyle } from 'react-native';
import { SvgXml } from 'react-native-svg';

/** Draws one of the SVG charts from src/report/charts.ts, scaled to the width available. */
export function Chart({ xml, aspect, style }: { xml: string; aspect: number; style?: StyleProp<ViewStyle> }) {
  // The drawing carries its description for the PDF. On screen it goes on the wrapper instead.
  const label = xml.match(/aria-label="([^"]*)"/)?.[1]?.replace(/&quot;/g, '"').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&');
  const clean = xml.replace(/ role="img"/, '').replace(/ aria-label="[^"]*"/, '');
  return (
    <View style={[{ width: '100%', aspectRatio: aspect }, style]} accessible accessibilityRole="image" accessibilityLabel={label}>
      <SvgXml xml={clean} width="100%" height="100%" />
    </View>
  );
}
