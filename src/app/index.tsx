import { StatusBar } from 'expo-status-bar';
import { Text, View } from 'react-native';

export default function BootScreen() {
  return (
    <View className="flex-1 items-center justify-center bg-stone-50 px-6">
      <StatusBar style="dark" />
      <Text className="text-3xl font-semibold tracking-tight text-stone-900">
        Hearth
      </Text>
      <Text className="mt-2 text-center text-base text-stone-600">
        Family finance and fast capture foundation ready.
      </Text>
    </View>
  );
}
