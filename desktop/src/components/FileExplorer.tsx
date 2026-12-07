
import { useEffect, useState } from "react";
import "./FileExplorer.css";

type FileExplorerProps = {
  setEditorContent: (content: string) => void;
  setCurrentFile: (path: string) => void;
};

type Entry = {
  name: string;
  path: string;
  isDirectory: boolean;
};

const electronAPI = (window as any).electronAPI;

export default function FileExplorer({
  setEditorContent,
  setCurrentFile,
}: FileExplorerProps) {
  const [workspaceRoot, setWorkspaceRoot] = useState("");
  const [rootFiles, setRootFiles] = useState<Entry[]>([]);
  const [expandedFolders, setExpandedFolders] = useState<string[]>([]);
  const [folderContents, setFolderContents] = useState<
    Record<string, Entry[]>
  >({});
  const [selectedEntry, setSelectedEntry] = useState<Entry | null>(null);

  const [contextMenu, setContextMenu] = useState({
    visible: false,
    x: 0,
    y: 0,
  });

  const [showNewFileModal, setShowNewFileModal] = useState(false);
  const [newFileName, setNewFileName] = useState("");

  const [showNewFolderModal, setShowNewFolderModal] = useState(false);
  const [newFolderName, setNewFolderName] = useState("");

  const [showRenameModal, setShowRenameModal] = useState(false);
  const [renameValue, setRenameValue] = useState("");

  const [showDeleteModal, setShowDeleteModal] = useState(false);

  const loadRootFiles = async (rootPath?: string) => {
    try {
      const root = rootPath || await electronAPI.getWorkspaceRoot();

      const files = electronAPI.getDirectoryContents(root);

      setWorkspaceRoot(root);
      setRootFiles(files);

      return root;
    } catch (error) {
      console.error("Failed to load workspace:", error);
      alert("Unable to load the project folder.");
      return null;
    }
  };

  useEffect(() => {
    loadRootFiles();
  }, []);

  const refreshFolder = (folderPath: string) => {
    try {
      const contents = electronAPI.getDirectoryContents(folderPath);

      setFolderContents((prev: Record<string, Entry[]>) => ({
        ...prev,
        [folderPath]: contents,
      }));
    } catch (error) {
      console.error("Failed to refresh folder:", error);
    }
  };

  const openFolder = async () => {
    try {
      const selectedRoot = await electronAPI.openFolder();

      if (!selectedRoot) {
        return;
      }

      setWorkspaceRoot(selectedRoot);
      setRootFiles([]);
      setFolderContents({});
      setExpandedFolders([]);
      setSelectedEntry(null);

      setEditorContent("");
      setCurrentFile("");

      await loadRootFiles(selectedRoot);
    } catch (error) {
      console.error("Failed to open project folder:", error);
      alert("Unable to open the selected project folder.");
    }
  };

  const openFile = (filePath: string) => {
    try {
      const content = electronAPI.readFile(filePath);

      setEditorContent(content);
      setCurrentFile(filePath);
    } catch (error) {
      console.error("Failed to open file:", error);
      alert("Unable to open this file.");
    }
  };

  const toggleFolder = (folderPath: string) => {
    if (expandedFolders.includes(folderPath)) {
      setExpandedFolders((prev) =>
        prev.filter((folder) => folder !== folderPath)
      );
      return;
    }

    refreshFolder(folderPath);

    setExpandedFolders((prev) => [...prev, folderPath]);
  };

  const renderTree = (entries: Entry[], level = 0) => {
    return entries.map((entry) => (
      <div key={entry.path}>
        <div
          className="explorer-item"
          style={{
            marginLeft: `${level * 20}px`,
          }}
          onContextMenu={(e) => {
            e.preventDefault();
            e.stopPropagation();

            setSelectedEntry(entry);

            setContextMenu({
              visible: true,
              x: e.pageX,
              y: e.pageY,
            });
          }}
          onClick={(e) => {
            e.stopPropagation();

            setContextMenu({
              visible: false,
              x: 0,
              y: 0,
            });

            if (entry.isDirectory) {
              toggleFolder(entry.path);
            } else {
              openFile(entry.path);
            }
          }}
        >
          {entry.isDirectory
            ? expandedFolders.includes(entry.path)
              ? "▼ 📁 "
              : "▶ 📁 "
            : "📄 "}

          {entry.name}
        </div>

        {entry.isDirectory &&
          expandedFolders.includes(entry.path) &&
          folderContents[entry.path] &&
          renderTree(folderContents[entry.path], level + 1)}
      </div>
    ));
  };

  const getSelectedParentPath = () => {
    if (!selectedEntry) {
      return workspaceRoot;
    }

    return selectedEntry.isDirectory
      ? selectedEntry.path
      : electronAPI.getParentPath(selectedEntry.path);
  };

  const handleCreateFile = () => {
    if (!selectedEntry || !newFileName.trim()) {
      return;
    }

    try {
      const parentPath = getSelectedParentPath();

      const newFilePath = electronAPI.joinPath(
        parentPath,
        newFileName.trim()
      );

      electronAPI.createFile(newFilePath);

      loadRootFiles(workspaceRoot);
      refreshFolder(parentPath);
      openFile(newFilePath);

      setShowNewFileModal(false);
      setNewFileName("");
      setSelectedEntry(null);
    } catch (error) {
      console.error("Failed to create file:", error);
      alert("Unable to create the file.");
    }
  };

  const handleCreateFolder = () => {
    if (!selectedEntry || !newFolderName.trim()) {
      return;
    }

    try {
      const parentPath = getSelectedParentPath();

      const newFolderPath = electronAPI.joinPath(
        parentPath,
        newFolderName.trim()
      );

      electronAPI.createFolder(newFolderPath);

      loadRootFiles(workspaceRoot);
      refreshFolder(parentPath);

      setShowNewFolderModal(false);
      setNewFolderName("");
      setSelectedEntry(null);
    } catch (error) {
      console.error("Failed to create folder:", error);
      alert("Unable to create the folder.");
    }
  };

  const handleRename = () => {
    if (!selectedEntry || !renameValue.trim()) {
      return;
    }

    try {
      const parentPath = electronAPI.getParentPath(
        selectedEntry.path
      );

      const newPath = electronAPI.joinPath(
        parentPath,
        renameValue.trim()
      );

      electronAPI.renamePath(selectedEntry.path, newPath);

      loadRootFiles(workspaceRoot);
      refreshFolder(parentPath);

      setShowRenameModal(false);
      setRenameValue("");
      setSelectedEntry(null);
    } catch (error) {
      console.error("Failed to rename entry:", error);
      alert("Unable to rename this entry.");
    }
  };

  const handleDelete = () => {
    if (!selectedEntry) {
      return;
    }

    try {
      const parentPath = electronAPI.getParentPath(
        selectedEntry.path
      );

      electronAPI.deletePath(selectedEntry.path);

      loadRootFiles(workspaceRoot);
      refreshFolder(parentPath);

      setShowDeleteModal(false);
      setSelectedEntry(null);
    } catch (error) {
      console.error("Failed to delete entry:", error);
      alert("Unable to delete this entry.");
    }
  };

  return (
    <div
      className="explorer-container"
      onClick={() => {
        setContextMenu({
          visible: false,
          x: 0,
          y: 0,
        });
      }}
    >
      <div
        style={{
          display: "flex",
          alignItems: "center",
          justifyContent: "space-between",
          padding: "0 10px",
        }}
      >
        <h3 className="explorer-title">Explorer</h3>

        <button
          onClick={(e) => {
            e.stopPropagation();
            openFolder();
          }}
          title="Open another project folder"
        >
          Open Folder
        </button>
      </div>

      {workspaceRoot && (
        <div
          style={{
            padding: "4px 10px 8px",
            fontSize: "11px",
            opacity: 0.7,
            overflow: "hidden",
            textOverflow: "ellipsis",
            whiteSpace: "nowrap",
          }}
          title={workspaceRoot}
        >
          {workspaceRoot}
        </div>
      )}

      <div className="explorer-tree">
        {renderTree(rootFiles)}
      </div>

      {contextMenu.visible && selectedEntry && (
        <div
          className="context-menu"
          style={{
            top: contextMenu.y,
            left: contextMenu.x,
          }}
          onClick={(e) => e.stopPropagation()}
        >
          <div
            className="context-menu-item"
            onClick={() => setShowNewFileModal(true)}
          >
            New File
          </div>

          <div
            className="context-menu-item"
            onClick={() => setShowNewFolderModal(true)}
          >
            New Folder
          </div>

          <div
            className="context-menu-item"
            onClick={() => {
              setRenameValue(selectedEntry.name);
              setShowRenameModal(true);
            }}
          >
            Rename
          </div>

          <div
            className="context-menu-item"
            onClick={() => setShowDeleteModal(true)}
          >
            Delete
          </div>
        </div>
      )}

      {showNewFileModal && (
        <div className="modal-overlay">
          <div className="modal">
            <h3>New File</h3>

            <input
              type="text"
              placeholder="example.py"
              value={newFileName}
              onChange={(e) => setNewFileName(e.target.value)}
            />

            <div className="modal-buttons">
              <button onClick={handleCreateFile}>
                Create
              </button>

              <button
                onClick={() => {
                  setShowNewFileModal(false);
                  setNewFileName("");
                }}
              >
                Cancel
              </button>
            </div>
          </div>
        </div>
      )}

      {showNewFolderModal && (
        <div className="modal-overlay">
          <div className="modal">
            <h3>New Folder</h3>

            <input
              type="text"
              placeholder="folder_name"
              value={newFolderName}
              onChange={(e) => setNewFolderName(e.target.value)}
            />

            <div className="modal-buttons">
              <button onClick={handleCreateFolder}>
                Create
              </button>

              <button
                onClick={() => {
                  setShowNewFolderModal(false);
                  setNewFolderName("");
                }}
              >
                Cancel
              </button>
            </div>
          </div>
        </div>
      )}

      {showRenameModal && (
        <div className="modal-overlay">
          <div className="modal">
            <h3>Rename</h3>

            <input
              type="text"
              value={renameValue}
              onChange={(e) => setRenameValue(e.target.value)}
            />

            <div className="modal-buttons">
              <button onClick={handleRename}>
                Rename
              </button>

              <button
                onClick={() => {
                  setShowRenameModal(false);
                  setRenameValue("");
                }}
              >
                Cancel
              </button>
            </div>
          </div>
        </div>
      )}

      {showDeleteModal && selectedEntry && (
        <div className="modal-overlay">
          <div className="modal">
            <h3>Delete</h3>

            <p>
              Delete "{selectedEntry.name}"?
            </p>

            <div className="modal-buttons">
              <button onClick={handleDelete}>
                Delete
              </button>

              <button
                onClick={() => setShowDeleteModal(false)}
              >
                Cancel
              </button>
            </div>
          </div>
        </div>
      )}

      {selectedEntry && (
        <div className="selected-entry">
          Selected: {selectedEntry.name}
        </div>
      )}
    </div>
  );
}
