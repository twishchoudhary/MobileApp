import { View, Text, StyleSheet, PixelRatio } from "react-native";

export default function App() {
  const p = PixelRatio.get();
  console.log("Pixel ratio :", p);

  return (
    <View style={styles.container}>
      <View style={[styles.box, styles.red]}>
        <Text>1</Text>
      </View>
      <View style={[styles.box, styles.blue]}>
        <Text>1</Text>
      </View>
      <View style={[styles.box, styles.yellow]}>
        <Text>1</Text>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    justifyContent: "center",
    alignItems: "center"
  },
  text: {
    fontSize: 40,
  },
  box: {
    height: 80,
    width: 80,
    borderWidth: 2,
    borderColor: "gray",
    borderRadius: 5,
  },
  red: {
    backgroundColor: "red",
    flex: 4
  },
  blue: {
    backgroundColor: "blue",
    flex: 1
  },
  yellow: {
    backgroundColor: "gray",
    flex: 1
  },
});
