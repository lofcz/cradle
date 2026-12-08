import QtQuick
import QtQuick.Layouts
import QtQuick.Controls as QQC2
import org.kde.plasma.plasmoid
import org.kde.plasma.core as PlasmaCore
import org.kde.plasma.components as PC
import org.kde.plasma.extras as PlasmaExtras
import org.kde.plasma.plasma5support as P5Support
import org.kde.kirigami as Kirigami

PlasmoidItem {
    id: root
    readonly property string hub: "http://127.0.0.1:47823"
    readonly property string defaultCwd: ""
    property var st: null
    property bool hubUp: false
    property var spaces: []
    property var monitors: st ? st.monitors.filter(m => m.kind !== "meet") : []
    property var allMonitors: st ? st.monitors : []
    property var meets: []
    readonly property int meetsLive: meets.filter(x => x.status === "in-call" || x.status === "joining" || x.status === "starting").length
    readonly property int listening: monitors.filter(m => m.status === "listening").length
    readonly property int problems: monitors.filter(m => m.status === "offline").length
    readonly property int queued: monitors.reduce((a, m) => a + m.queued, 0)
    property int now: Date.now()

    Plasmoid.status: monitors.length ? PlasmaCore.Types.ActiveStatus : PlasmaCore.Types.PassiveStatus
    toolTipMainText: "Chat monitors"
    toolTipSubText: !hubUp ? "gchat-hub is not running" : monitors.length === 0 ? "No monitors"
        : monitors.map(m => m.name + ": " + statusText(m)).join("\n")

    function statusColor(s) {
        return s === "listening" ? Kirigami.Theme.positiveTextColor : s === "working" ? Kirigami.Theme.neutralTextColor
             : s === "paused" ? Kirigami.Theme.disabledTextColor : Kirigami.Theme.negativeTextColor
    }
    function ago(t) {
        if (!t) return ""
        const s = Math.max(0, Math.round((now - (typeof t === "number" ? t : Date.parse(String(t).replace(/(\.\d{3})\d+/, "$1")))) / 1000))
        return s < 60 ? s + " s" : s < 3600 ? Math.round(s / 60) + " min" : s < 86400 ? Math.round(s / 3600) + " h" : Math.round(s / 86400) + " d"
    }
    function statusText(m) {
        const extra = (m.triaging ? " · triaging" : "") + (m.held ? " · " + m.held + " skipped" : "")
        return baseStatus(m) + extra
    }
    function baseStatus(m) {
        if (m.status === "listening") return (m.heldOpen ? "held while the agy window is open" : "listening") + (m.armedAt ? " · " + ago(m.armedAt) : "") + (m.queued && m.delivery === "push" ? " · " + m.queued + " waiting" : "")
        if (m.status === "working") return "working" + (m.queued ? " · " + m.queued + " waiting" : "")
        if (m.status === "paused") return "paused" + (m.queued ? " · " + m.queued + " held" : "")
        if (m.status === "error") return "delivery failed, retrying · " + (m.error || "")
        return (m.sessionAlive ? "session open, not listening" : "no session") + (m.queued ? " · " + m.queued + " waiting" : "")
    }

    function api(method, path, body, cb) {
        const x = new XMLHttpRequest()
        x.onreadystatechange = () => {
            if (x.readyState !== XMLHttpRequest.DONE) return
            if (path === "/state") hubUp = x.status === 200
            let j = null; try { j = JSON.parse(x.responseText) } catch (e) {}
            if (x.status >= 400 && j && j.error) errorText = j.error
            if (cb) cb(x.status, j)
        }
        x.open(method, hub + path)
        if (body !== undefined) {
            x.setRequestHeader("Content-Type", typeof body === "string" ? "text/plain" : "application/json")
            x.send(typeof body === "string" ? body : JSON.stringify(body))
        } else x.send()
    }
    property string errorText: ""
    function refresh() {
        api("GET", "/state", undefined, (s, j) => { if (s === 200) st = j; now = Date.now() })
        api("GET", "/meets", undefined, (s, j) => { if (s === 200) meets = j.meetings })
    }
    function joinMeet(url, agent) { errorText = ""; api("POST", "/meets", { url: url, agent: agent }, (s, j) => refresh()) }
    function leaveMeet(code) { api("POST", "/meets/" + encodeURIComponent(code) + "/leave", {}, () => refresh()) }
    function meetMonitor(x) { return allMonitors.find(m => m.name === x.monitor) }
    function meetColor(s) { return s === "in-call" ? Kirigami.Theme.positiveTextColor : (s === "joining" || s === "starting") ? Kirigami.Theme.neutralTextColor : s === "failed" ? Kirigami.Theme.negativeTextColor : Kirigami.Theme.disabledTextColor }
    function loadSpaces() { api("GET", "/spaces", undefined, (s, j) => { if (s === 200) spaces = j.spaces.filter(x => x.type !== "DIRECT_MESSAGE" || x.displayName !== "(app DM)") }) }

    P5Support.DataSource {
        id: exec
        engine: "executable"
        onNewData: (source, data) => disconnectSource(source)
        function run(cmd) { connectSource(cmd) }
    }
    function q(s) { return "'" + String(s).replace(/'/g, "'\\''") + "'" }
    readonly property var agents: ["claude", "codex", "cx", "agy"]
    // Opens the monitor's session in Konsole. The hub builds the command for the monitor's CLI
    // (claude/codex/cx/agy) and, for push agents without a session, creates one first.
    property string opening: ""
    function openSession(m) {
        opening = m.name
        api("GET", "/open/" + encodeURIComponent(m.name), undefined, (s, j) => {
            opening = ""
            if (s !== 200 || !j) return
            const cwd = j.cwd || defaultCwd
            // a separate systemd unit, not a child: plasmashell's executable engine kills what it started when plasmashell exits
            exec.run("systemd-run --user --collect --quiet konsole " + (cwd ? "--workdir " + q(cwd) + " " : "") + "-p tabtitle=" + q("gchat " + m.name) + " -e bash -lc " + q(j.cmd + "; exec bash"))
        })
    }
    function editFile(path) { exec.run("bash -c " + q("xdg-open \"$HOME" + path.slice(1) + "\"")) }

    Timer { interval: root.expanded ? 1500 : 5000; running: true; repeat: true; triggeredOnStart: true; onTriggered: root.refresh() }
    onExpandedChanged: () => { if (expanded) { refresh(); loadSpaces() } }

    compactRepresentation: MouseArea {
        id: compact
        hoverEnabled: true
        acceptedButtons: Qt.LeftButton | Qt.MiddleButton
        onClicked: root.expanded = !root.expanded
        Layout.minimumWidth: Kirigami.Units.iconSizes.medium
        Kirigami.Icon {
            id: icon
            anchors.centerIn: parent
            width: Math.min(parent.width, parent.height) * 0.75; height: width
            source: "dialog-messages"
            active: compact.containsMouse
            opacity: root.hubUp ? 1 : 0.45
        }
        Rectangle {   // overall state: green all listening, amber some working, red something offline/hub down
            width: Math.max(6, icon.width * 0.3); height: width; radius: width / 2
            anchors { right: icon.right; bottom: icon.bottom }
            border { width: 1; color: Kirigami.Theme.backgroundColor }
            visible: root.monitors.length > 0 || !root.hubUp
            color: !root.hubUp || root.problems ? Kirigami.Theme.negativeTextColor
                 : root.listening === root.monitors.filter(m => m.status !== "paused").length ? Kirigami.Theme.positiveTextColor : Kirigami.Theme.neutralTextColor
        }
        Rectangle {   // messages waiting for a session
            visible: root.queued > 0
            anchors { right: icon.right; top: icon.top; rightMargin: -width / 4; topMargin: -height / 4 }
            height: Math.max(12, icon.height * 0.45); width: Math.max(height, badge.implicitWidth + 6); radius: height / 2
            color: Kirigami.Theme.highlightColor
            PC.Label { id: badge; anchors.centerIn: parent; text: root.queued; color: Kirigami.Theme.highlightedTextColor; font.pixelSize: parent.height * 0.75; font.bold: true }
        }
    }

    fullRepresentation: PlasmaExtras.Representation {
        Layout.preferredWidth: Kirigami.Units.gridUnit * 30
        Layout.preferredHeight: Kirigami.Units.gridUnit * 34
        Layout.minimumWidth: Kirigami.Units.gridUnit * 22
        Layout.minimumHeight: Kirigami.Units.gridUnit * 18
        collapseMarginsHint: true

        header: PlasmaExtras.PlasmoidHeading {
            ColumnLayout {
                anchors.fill: parent
                spacing: 0
                RowLayout {
                    Layout.fillWidth: true
                    Kirigami.Heading { level: 3; text: "Chat monitors"; Layout.fillWidth: true }
                    PC.Label {
                        text: root.hubUp ? root.listening + "/" + root.monitors.length + " listening" : "hub down"
                        color: root.hubUp ? Kirigami.Theme.disabledTextColor : Kirigami.Theme.negativeTextColor
                    }
                    PC.ToolButton { icon.name: "view-refresh"; onClicked: root.refresh(); PC.ToolTip.text: "Refresh"; PC.ToolTip.visible: hovered }
                }
                PC.TabBar {
                    id: tabs
                    Layout.fillWidth: true
                    PC.TabButton { text: "Monitors" }
                    PC.TabButton { text: root.meetsLive ? "Meets (" + root.meetsLive + ")" : "Meets" }
                    PC.TabButton { text: "Global rules" }
                    PC.TabButton { text: "Add" }
                }
            }
        }

        StackLayout {
            anchors.fill: parent
            currentIndex: tabs.currentIndex

            // ---------------- monitors
            Item {
                PlasmaExtras.PlaceholderMessage {
                    anchors.centerIn: parent; width: parent.width - Kirigami.Units.gridUnit * 4
                    visible: !root.hubUp || root.monitors.length === 0
                    iconName: root.hubUp ? "dialog-messages" : "network-disconnect"
                    text: root.hubUp ? "No monitors yet" : "gchat-hub is not running"
                    explanation: root.hubUp ? "Add one in the Add tab." : "systemctl --user start gchat-hub"
                }
                PC.ScrollView {
                    anchors.fill: parent
                    visible: root.hubUp && root.monitors.length > 0
                    contentWidth: availableWidth
                    ListView {
                        id: list
                        model: root.monitors
                        spacing: Kirigami.Units.smallSpacing
                        topMargin: Kirigami.Units.smallSpacing
                        delegate: MonitorDelegate { width: list.width; m: modelData; app: root }
                    }
                }
            }

            // ---------------- meets: one ad-hoc monitor per meeting
            ColumnLayout {
                spacing: Kirigami.Units.smallSpacing
                RowLayout {
                    Layout.fillWidth: true; Layout.margins: Kirigami.Units.smallSpacing
                    PC.TextField { id: meetUrl; Layout.fillWidth: true; placeholderText: "Meet link or code (abc-defg-hij)"; onAccepted: joinBtn.clicked() }
                    PC.ComboBox { id: meetAgent; model: root.agents; Layout.preferredWidth: Kirigami.Units.gridUnit * 6 }
                    PC.Button { id: joinBtn; text: "Join"; icon.name: "call-start"; enabled: /[a-z]{3}-[a-z]{4}-[a-z]{3}/.test(meetUrl.text)
                        onClicked: { root.joinMeet(meetUrl.text.trim(), root.agents[meetAgent.currentIndex]); meetUrl.text = "" } }
                }
                PC.Label { visible: root.errorText !== ""; text: root.errorText; color: Kirigami.Theme.negativeTextColor; Layout.leftMargin: Kirigami.Units.largeSpacing; wrapMode: Text.WordWrap; Layout.fillWidth: true }
                PlasmaExtras.PlaceholderMessage {
                    Layout.fillWidth: true; Layout.fillHeight: true
                    visible: root.meets.length === 0
                    iconName: "camera-video"
                    text: "No meetings"
                    explanation: "Paste a Meet link, or click the cradle button in Chromium on a Meet tab. Someone in the meeting has to admit the AI."
                }
                PC.ScrollView {
                    Layout.fillWidth: true; Layout.fillHeight: true
                    visible: root.meets.length > 0
                    contentWidth: availableWidth
                    ListView {
                        id: meetList
                        model: root.meets
                        spacing: Kirigami.Units.smallSpacing
                        delegate: Rectangle {
                            width: meetList.width
                            implicitHeight: mcol.implicitHeight + Kirigami.Units.largeSpacing
                            radius: Kirigami.Units.cornerRadius
                            color: mhover.hovered ? Qt.alpha(Kirigami.Theme.highlightColor, 0.08) : "transparent"
                            HoverHandler { id: mhover }
                            ColumnLayout {
                                id: mcol
                                anchors { left: parent.left; right: parent.right; top: parent.top; margins: Kirigami.Units.smallSpacing * 1.5 }
                                spacing: Kirigami.Units.smallSpacing
                                RowLayout {
                                    Layout.fillWidth: true
                                    Rectangle { width: Kirigami.Units.gridUnit * 0.6; height: width; radius: width / 2; color: root.meetColor(modelData.status)
                                        SequentialAnimation on opacity { running: modelData.status === "joining" || modelData.status === "starting"; loops: Animation.Infinite; NumberAnimation { to: 0.3; duration: 700 } NumberAnimation { to: 1; duration: 700 } } }
                                    ColumnLayout {
                                        spacing: 0; Layout.fillWidth: true
                                        RowLayout { PC.Label { text: modelData.code; font.bold: true } PC.Label { text: modelData.agent + (modelData.roster.length ? " · " + modelData.roster.join(", ") : ""); color: Kirigami.Theme.disabledTextColor; elide: Text.ElideRight; Layout.fillWidth: true } }
                                        PC.Label { text: modelData.status + (modelData.started ? " · " + root.ago(modelData.started) : "") + (modelData.error ? " · " + modelData.error : ""); color: root.meetColor(modelData.status); font: Kirigami.Theme.smallFont; elide: Text.ElideRight; Layout.fillWidth: true }
                                    }
                                    PC.ToolButton { icon.name: "internet-web-browser"; onClicked: Qt.openUrlExternally(modelData.url); PC.ToolTip.text: "Open the meeting"; PC.ToolTip.visible: hovered }
                                    PC.ToolButton { icon.name: "utilities-terminal"; enabled: !modelData.sessionAlive && root.meetMonitor(modelData) !== undefined
                                        onClicked: root.openSession(root.meetMonitor(modelData)); PC.ToolTip.text: modelData.sessionAlive ? "Agent session is open" : "Open the agent session"; PC.ToolTip.visible: hovered }
                                    PC.ToolButton { icon.name: "call-stop"; visible: modelData.status !== "ended" && modelData.status !== "failed"; onClicked: root.leaveMeet(modelData.code); PC.ToolTip.text: "Take the AI out of the meeting"; PC.ToolTip.visible: hovered }
                                }
                                Repeater {
                                    model: modelData.recent
                                    PC.Label {
                                        Layout.fillWidth: true; Layout.leftMargin: Kirigami.Units.gridUnit
                                        text: "<b>" + modelData.speaker + "</b> " + String(modelData.text).replace(/</g, "&lt;")
                                        textFormat: Text.StyledText; elide: Text.ElideRight; maximumLineCount: 1
                                        opacity: modelData.ai ? 0.7 : 1
                                    }
                                }
                            }
                        }
                    }
                }
            }

            // ---------------- global rules
            ColumnLayout {
                spacing: Kirigami.Units.smallSpacing
                PC.Label {
                    Layout.fillWidth: true; Layout.margins: Kirigami.Units.smallSpacing
                    wrapMode: Text.WordWrap; color: Kirigami.Theme.disabledTextColor
                    text: "Natural-language rules for every monitor. Saving pushes them to each session on its next wakeup (they replace what it was told before)."
                }
                RulesEditor {
                    Layout.fillWidth: true; Layout.fillHeight: true; Layout.margins: Kirigami.Units.smallSpacing
                    app: root
                    remote: root.st ? root.st.global : ""
                    path: "/rules/global"
                    file: "~/.config/ai-assistant/monitors/global.md"
                }
            }

            // ---------------- add
            ColumnLayout {
                spacing: Kirigami.Units.smallSpacing
                Kirigami.FormLayout {
                    Layout.fillWidth: true
                    PC.ComboBox {
                        id: spaceBox
                        Kirigami.FormData.label: "Space:"
                        Layout.preferredWidth: Kirigami.Units.gridUnit * 16
                        model: root.spaces.map(s => s.displayName)
                        onActivated: if (!nameField.edited) nameField.text = root.spaces[currentIndex].displayName.toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "")
                    }
                    PC.TextField { id: nameField; property bool edited: false; Kirigami.FormData.label: "Name:"; placeholderText: "e.g. myproject"; onTextEdited: edited = true }
                    PC.TextField { id: cwdField; Kirigami.FormData.label: "Project dir:"; text: root.defaultCwd; Layout.fillWidth: true }
                    PC.ComboBox { id: agentBox; Kirigami.FormData.label: "Agent:"; model: root.agents }
                    PC.CheckBox { id: dmBox; Kirigami.FormData.label: "App DMs:"; text: "Also receive direct messages to the app" }
                }
                PC.Label { Layout.leftMargin: Kirigami.Units.largeSpacing; text: "Instructions for this monitor:" }
                PC.ScrollView {
                    Layout.fillWidth: true; Layout.fillHeight: true; Layout.margins: Kirigami.Units.smallSpacing
                    PC.TextArea { id: newRules; wrapMode: TextEdit.Wrap; placeholderText: "e.g. Project: ~/src/myproject. When a task is done, commit and push." }
                }
                PC.Label { visible: root.errorText !== ""; text: root.errorText; color: Kirigami.Theme.negativeTextColor; Layout.leftMargin: Kirigami.Units.largeSpacing }
                RowLayout {
                    Layout.margins: Kirigami.Units.smallSpacing
                    Item { Layout.fillWidth: true }
                    PC.Button {
                        text: "Create && start session"
                        icon.name: "media-playback-start"
                        enabled: nameField.text.length > 0 && spaceBox.currentIndex >= 0
                        onClicked: {
                            root.errorText = ""
                            const sp = root.spaces[spaceBox.currentIndex]
                            const mon = { name: nameField.text, space: sp.name, cwd: cwdField.text, dm: dmBox.checked, agent: root.agents[agentBox.currentIndex] }
                            root.api("POST", "/monitors", mon, (s, j) => {
                                if (s !== 200) return
                                root.api("PUT", "/rules/" + encodeURIComponent(mon.name), newRules.text, () => {
                                    root.openSession(j); newRules.text = ""; nameField.text = ""; nameField.edited = false
                                    tabs.currentIndex = 0; root.refresh()
                                })
                            })
                        }
                    }
                }
            }
        }
    }
}
