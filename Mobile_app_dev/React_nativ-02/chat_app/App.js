import { Platform } from "react-native";
import { SafeAreaProvider } from "react-native-safe-area-context";
import { getFocusedRouteNameFromRoute, NavigationContainer } from "@react-navigation/native";
import { createNativeStackNavigator } from "@react-navigation/native-stack";
import { createBottomTabNavigator } from "@react-navigation/bottom-tabs";
import { Ionicons } from "@expo/vector-icons";
import BiometricLockOverlay from "./components/BiometricLockOverlay";
import { PlatformActionSheetProvider } from "./components/PlatformActionSheet";
import ChatList from "./screens/ChatList";
import ContactInfo from "./screens/ContactInfo";
import ContactsScreen from "./screens/Contacts";
import IndividualChat from "./screens/IndividualChat";
import NewChatModal from "./screens/NewChatModal";
import SettingsScreen from "./screens/Settings";
import { ChatProvider, useChat } from "./src/context/ChatContext";
import { ThemeProvider, useTheme } from "./src/theme/ThemeContext";

const RootStack = createNativeStackNavigator();
const ChatsStack = createNativeStackNavigator();
const ContactsStack = createNativeStackNavigator();
const SettingsStack = createNativeStackNavigator();
const Tab = createBottomTabNavigator();

function ChatsNavigator() {
  const { colors } = useTheme();
  return (
    <ChatsStack.Navigator
      screenOptions={{
        headerStyle: { backgroundColor: colors.surface },
        headerTintColor: colors.primary,
        headerTitleStyle: { color: colors.text, fontWeight: "700" },
        headerShadowVisible: Platform.OS === "ios",
      }}
    >
      <ChatsStack.Screen
        name="ChatList"
        component={ChatList}
        options={{
          title: "Chats",
          ...(Platform.OS === "ios" ? { headerLargeTitle: true } : {}),
        }}
      />
      <ChatsStack.Screen
        name="IndividualChat"
        component={IndividualChat}
        options={({ route }) => ({
          title: route.params?.name || "Chat",
          headerBackButtonDisplayMode: "minimal",
        })}
      />
      <ChatsStack.Screen
        name="ContactInfo"
        component={ContactInfo}
        options={{ title: "Contact Info" }}
      />
    </ChatsStack.Navigator>
  );
}

function ContactsNavigator() {
  const { colors } = useTheme();
  return (
    <ContactsStack.Navigator
      screenOptions={{
        headerStyle: { backgroundColor: colors.surface },
        headerTintColor: colors.primary,
        headerTitleStyle: { color: colors.text, fontWeight: "700" },
      }}
    >
      <ContactsStack.Screen
        name="ContactsHome"
        component={ContactsScreen}
        options={{
          title: "Contacts",
          ...(Platform.OS === "ios" ? { headerLargeTitle: true } : {}),
        }}
      />
    </ContactsStack.Navigator>
  );
}

function SettingsNavigator() {
  const { colors } = useTheme();
  return (
    <SettingsStack.Navigator
      screenOptions={{
        headerStyle: { backgroundColor: colors.surface },
        headerTintColor: colors.primary,
        headerTitleStyle: { color: colors.text, fontWeight: "700" },
      }}
    >
      <SettingsStack.Screen
        name="SettingsHome"
        component={SettingsScreen}
        options={{
          title: "Settings",
          ...(Platform.OS === "ios" ? { headerLargeTitle: true } : {}),
        }}
      />
    </SettingsStack.Navigator>
  );
}

function MainTabs() {
  const { colors } = useTheme();
  const { totalUnread } = useChat();

  return (
    <Tab.Navigator
      screenOptions={({ route }) => ({
        headerShown: false,
        tabBarActiveTintColor: colors.primary,
        tabBarInactiveTintColor: colors.textMuted,
        tabBarStyle: {
          backgroundColor: colors.surface,
          borderTopColor: colors.border,
        },
        tabBarIcon: ({ focused, color, size }) => {
          let iconName = "chatbubbles-outline";
          if (route.name === "ChatsTab") {
            iconName = focused ? "chatbubbles" : "chatbubbles-outline";
          } else if (route.name === "ContactsTab") {
            iconName = focused ? "people" : "people-outline";
          } else if (route.name === "SettingsTab") {
            iconName = focused ? "settings" : "settings-outline";
          }
          return <Ionicons name={iconName} size={size} color={color} />;
        },
      })}
    >
      <Tab.Screen
        name="ChatsTab"
        component={ChatsNavigator}
        options={({ route }) => {
          const focusedRoute = getFocusedRouteNameFromRoute(route) ?? "ChatList";
          const hideTabBar = focusedRoute === "IndividualChat" || focusedRoute === "ContactInfo";
          return {
            title: "Chats",
            tabBarBadge: totalUnread > 0 ? totalUnread : undefined,
            tabBarBadgeStyle: { backgroundColor: colors.primary, color: "#ffffff" },
            tabBarStyle: hideTabBar
              ? { display: "none" }
              : { backgroundColor: colors.surface, borderTopColor: colors.border },
          };
        }}
      />
      <Tab.Screen
        name="ContactsTab"
        component={ContactsNavigator}
        options={{ title: "Contacts" }}
      />
      <Tab.Screen
        name="SettingsTab"
        component={SettingsNavigator}
        options={{ title: "Settings" }}
      />
    </Tab.Navigator>
  );
}

function AppShell() {
  const { navigationTheme, colors } = useTheme();
  return (
    <NavigationContainer theme={navigationTheme}>
      <RootStack.Navigator>
        <RootStack.Screen
          name="MainTabs"
          component={MainTabs}
          options={{ headerShown: false }}
        />
        <RootStack.Screen
          name="NewChatModal"
          component={NewChatModal}
          options={{
            title: "New Chat",
            presentation: "modal",
            headerStyle: { backgroundColor: colors.surface },
            headerTitleStyle: { color: colors.text, fontWeight: "700" },
            headerTintColor: colors.primary,
          }}
        />
      </RootStack.Navigator>
      <BiometricLockOverlay />
    </NavigationContainer>
  );
}

export default function App() {
  return (
    <SafeAreaProvider>
      <ThemeProvider>
        <PlatformActionSheetProvider>
          <ChatProvider>
            <AppShell />
          </ChatProvider>
        </PlatformActionSheetProvider>
      </ThemeProvider>
    </SafeAreaProvider>
  );
}
