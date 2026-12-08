import QtQuick
import QtQuick.Layouts
import org.kde.plasma.components as PC
import org.kde.kirigami as Kirigami

// A text area bound to a rules file through the hub. Remote changes flow in while you are not editing;
// your edits are kept until you save (Ctrl+S) or revert.
ColumnLayout {
    id: ed
    property var app
    property string remote: ""
    property string path: ""
    property string file: ""
    property string base: ""      // remote text the current edit started from
    readonly property bool dirty: area.text !== base
    spacing: Kirigami.Units.smallSpacing
    onRemoteChanged: if (!dirty) { base = remote; area.text = remote }
    Component.onCompleted: { base = remote; area.text = remote }

    PC.ScrollView {
        Layout.fillWidth: true; Layout.fillHeight: true
        PC.TextArea {
            id: area
            wrapMode: TextEdit.Wrap
            placeholderText: "Plain language, e.g. \"Reply in Czech, tykání, keep it to two lines.\""
            Keys.onPressed: (e) => { if (e.key === Qt.Key_S && (e.modifiers & Qt.ControlModifier)) { ed.save(); e.accepted = true } }
        }
    }
    RowLayout {
        PC.Label {
            Layout.fillWidth: true; elide: Text.ElideRight
            color: ed.dirty ? Kirigami.Theme.neutralTextColor : Kirigami.Theme.disabledTextColor
            text: ed.dirty ? (ed.remote !== ed.base ? "Unsaved — changed elsewhere meanwhile" : "Unsaved changes") : "Saved · " + ed.file
        }
        PC.ToolButton { icon.name: "document-edit"; onClicked: ed.app.editFile(ed.file); PC.ToolTip.text: "Open in editor"; PC.ToolTip.visible: hovered }
        PC.Button { text: "Revert"; enabled: ed.dirty; onClicked: { ed.base = ed.remote; area.text = ed.remote } }
        PC.Button { text: "Save"; icon.name: "document-save"; enabled: ed.dirty; onClicked: ed.save() }
    }
    function save() {
        const t = area.text
        app.api("PUT", path, t, (s) => { if (s === 200) { base = t; app.refresh() } })
    }
}
