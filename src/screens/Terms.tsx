import React from 'react';
import { BackHandler, Image, ScrollView, View } from 'react-native';
import { SHORT, TERMS } from '../lib/legal';
import { setState } from '../lib/store';
import { FocusGroup, isTV } from '../platform/tv';
import { Button, Icon } from '../ui/kit';
import { Text } from '../ui/Text';
import { C, useLayout } from '../ui/theme';

/** Pokazuje se pri prvom pokretanju i nakon bitne promjene uvjeta */
export function TermsScreen() {
  const { phone } = useLayout();
  return (
    <ScrollView style={{ flex: 1, backgroundColor: C.bg }} contentContainerStyle={{ flexGrow: 1, alignItems: 'center', justifyContent: 'center', padding: phone ? 22 : 30, paddingTop: phone ? 60 : 30 }}>
      <View style={{ width: '100%', maxWidth: 660 }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, marginLeft: -16 }}>
          <Image source={require('../../assets/logo.png')} style={{ width: 104, height: 104 }} />
          <View style={{ flex: 1 }}>
            <Text style={{ color: C.text, fontSize: 25, fontWeight: '800' }}>Prije nego počneš</Text>
            <Text style={{ color: C.dim, fontSize: 14, marginTop: 2 }}>Danny TV, player za privatnu upotrebu</Text>
          </View>
        </View>
        {SHORT.map((t) => (
          <View key={t} style={{ flexDirection: 'row', gap: 12, marginTop: 12 }}>
            <Icon name="check-circle-outline" size={20} color={C.ember} />
            <Text style={{ flex: 1, color: C.text, fontSize: 15, lineHeight: 21 }}>{t}</Text>
          </View>
        ))}
        <Text style={{ color: C.faint, fontSize: 13, lineHeight: 18, marginTop: 16 }}>Cijeli tekst je u Postavke, O aplikaciji. Ako se ne slažeš, nemoj koristiti aplikaciju.</Text>
        <FocusGroup style={{ flexDirection: 'row', gap: 10, marginTop: 16 }}>
          <Button primary autoFocus title="Razumijem i prihvaćam" onPress={() => setState({ terms: TERMS })} />
          {isTV ? <Button title="Izađi" onPress={() => BackHandler.exitApp()} /> : null}
        </FocusGroup>
      </View>
    </ScrollView>
  );
}
