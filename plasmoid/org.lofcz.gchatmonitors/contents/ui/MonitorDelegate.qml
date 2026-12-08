import QtQuick
import QtQuick.Layouts
import org.kde.plasma.components as PC
import org.kde.kirigami as Kirigami

Rectangle {
    id: d
    property var m
    property var app
    property bool open: false
    property bool confirmDelete: false
    implicitHeight: col.implicitHeight + Kirigami.Units.largeSpacing
    radius: Kirigami.Units.cornerRadius
    color: hover.hovered || open ? Qt.alpha(Kirigami.Theme.highlightColor, 0.08) : "transparent"
    border { width: open ? 1 : 0; color: Qt.alpha(Kirigami.Theme.highlightColor, 0.4) }
    HoverHandler { id: hover }

    ColumnLayout {
        id: col
        anchors { left: parent.left; right: parent.right; top: parent.top; margins: Kirigami.Units.smallSpacing * 1.5 }
        spacing: Kirigami.Units.smallSpacing

        RowLayout {
            Layout.fillWidth: true
            Rectangle {
                width: Kirigami.Units.gridUnit * 0.6; height: width; radius: width / 2
                color: d.app.statusColor(d.m.status)
                SequentialAnimation on opacity { running: d.m.status === "working"; loops: Animation.Infinite; NumberAnimation { to: 0.3; duration: 700 } NumberAnimation { to: 1; duration: 700 } }
            }
            ColumnLayout {
                spacing: 0; Layout.fillWidth: true
                MouseArea { Layout.fillWidth: true; implicitHeight: title.implicitHeight; onClicked: d.open = !d.open; cursorShape: Qt.PointingHandCursor
                    RowLayout { id: title; width: parent.width
                        PC.Label { text: d.m.name; font.bold: true }
                        PC.Label { text: (d.m.agent || "claude") + " · " + d.m.space + (d.m.dm ? " + DMs" : ""); color: Kirigami.Theme.disabledTextColor; elide: Text.ElideRight; Layout.fillWidth: true }
                    }
                }
                PC.Label { text: d.app.statusText(d.m) + (d.m.rulesPending ? " · new rules pending" : ""); color: d.app.statusColor(d.m.status); font: Kirigami.Theme.smallFont }
            }
            PC.ToolButton {
                icon.name: d.m.paused ? "media-playback-start" : "media-playback-pause"
                onClicked: d.app.api("PATCH", "/monitors/" + encodeURIComponent(d.m.name), { paused: !d.m.paused }, () => d.app.refresh())
                PC.ToolTip.text: d.m.paused ? "Resume (held messages are delivered)" : "Pause (messages are held, the session stays)"; PC.ToolTip.visible: hovered
            }
            PC.ToolButton {
                icon.name: "utilities-terminal"
                enabled: !d.m.sessionAlive && d.app.opening !== d.m.name
                onClicked: d.app.openSession(d.m)
                PC.ToolTip.text: d.app.opening === d.m.name ? "Starting the session…" : d.m.sessionAlive ? "Session is already open" : (d.m.session ? "Resume the " : "Start a ") + (d.m.agent || "claude") + " session in Konsole"; PC.ToolTip.visible: hovered
            }
            PC.ToolButton { icon.name: d.open ? "arrow-up" : "document-edit"; onClicked: d.open = !d.open; PC.ToolTip.text: "Instructions"; PC.ToolTip.visible: hovered }
        }

        // last message
        PC.Label {
            Layout.fillWidth: true; Layout.leftMargin: Kirigami.Units.gridUnit
            visible: d.m.recent.length > 0 && !d.open
            text: d.m.recent.length ? "<b>" + d.m.recent[0].sender + "</b> " + d.m.recent[0].text.replace(/</g, "&lt;") : ""
            opacity: d.m.recent.length && String(d.m.recent[0].triage).startsWith("skipped") ? 0.55 : 1
            textFormat: Text.StyledText; elide: Text.ElideRight; maximumLineCount: 1
            color: Kirigami.Theme.disabledTextColor; font: Kirigami.Theme.smallFont
        }

        ColumnLayout {
            visible: d.open
            Layout.fillWidth: true
            spacing: Kirigami.Units.smallSpacing
            Repeater {
                model: d.m.recent
                PC.Label {
                    Layout.fillWidth: true; Layout.leftMargin: Kirigami.Units.gridUnit
                    text: "<b>" + modelData.sender + "</b> · " + d.app.ago(modelData.time) + "  " + modelData.text.replace(/</g, "&lt;")
                    textFormat: Text.StyledText; elide: Text.ElideRight; maximumLineCount: 1; font: Kirigami.Theme.smallFont
                    opacity: String(modelData.triage).startsWith("skipped") ? 0.55 : 1
                    PC.ToolTip.text: modelData.triage ? (modelData.triage === "pending" ? "Triage pending…" : modelData.triage.startsWith("skipped") ? "Did not wake the session — " + modelData.triage.slice(9) : "Woke the session — " + modelData.triage.slice(6)) : ""
                    PC.ToolTip.visible: tipArea.containsMouse && modelData.triage !== undefined
                    MouseArea { id: tipArea; anchors.fill: parent; hoverEnabled: true; acceptedButtons: Qt.NoButton }
                }
            }
            PC.Label { text: "Instructions for " + d.m.name + ":"; Layout.topMargin: Kirigami.Units.smallSpacing }
            RulesEditor {
                Layout.fillWidth: true
                Layout.preferredHeight: Kirigami.Units.gridUnit * 11
                app: d.app
                remote: d.m.instructions
                path: "/rules/" + encodeURIComponent(d.m.name)
                file: "~/.config/ai-assistant/monitors/" + d.m.name + ".md"
            }
            RowLayout {
                PC.CheckBox {
                    text: "Smart triage"; checked: d.m.triage
                    onToggled: d.app.api("PATCH", "/monitors/" + encodeURIComponent(d.m.name), { triage: checked }, () => d.app.refresh())
                    PC.ToolTip.text: "A small model screens messages first; the session wakes only when it seems needed. Skipped messages reach it later as background."; PC.ToolTip.visible: hovered
                }
                PC.ComboBox {
                    Layout.preferredWidth: Kirigami.Units.gridUnit * 6
                    model: d.app.agents; currentIndex: Math.max(0, d.app.agents.indexOf(d.m.agent || "claude"))
                    onActivated: d.app.api("PATCH", "/monitors/" + encodeURIComponent(d.m.name), { agent: d.app.agents[currentIndex] }, () => d.app.refresh())
                    PC.ToolTip.text: "CLI that runs this monitor (switching starts a new session)"; PC.ToolTip.visible: hovered
                }
                PC.CheckBox {
                    text: "App DMs"; checked: !!d.m.dm
                    onToggled: d.app.api("PATCH", "/monitors/" + encodeURIComponent(d.m.name), { dm: checked }, () => d.app.refresh())
                }
                PC.Label { text: d.m.session ? "session " + d.m.session.slice(0, 8) : "no session"; color: Kirigami.Theme.disabledTextColor; font: Kirigami.Theme.smallFont; Layout.fillWidth: true; elide: Text.ElideRight }
                PC.Button {
                    text: d.confirmDelete ? "Really remove?" : "Remove"
                    icon.name: "edit-delete"
                    onClicked: {
                        if (!d.confirmDelete) { d.confirmDelete = true; resetTimer.restart(); return }
                        d.app.api("DELETE", "/monitors/" + encodeURIComponent(d.m.name), undefined, () => d.app.refresh())
                    }
                    Timer { id: resetTimer; interval: 3000; onTriggered: d.confirmDelete = false }
                }
            }
        }
    }
}
