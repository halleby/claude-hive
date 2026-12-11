# Network paths and other sites' requests refused

The hive never opens a network path (`\\server\share`, `//server/share`), and its API refuses a request a browser
says came from another site. Before, a web page you visited could make the hive on Windows look at a folder on a
stranger's server, and Windows signs in to a server it looks at.

## Detail
- **Two locks, since either alone leaves a gap.** `isNetworkPath` in `projects/folders.ts` covers Add project's folder
  completion and adding. The guard in `security.ts` reads `Sec-Fetch-Site`, because a page's image or redirect sends no
  `Origin`, which was the only thing it checked; a mockup's and a result's files are still let through.
- A project on a network share can't be added any more: "A project can't be on a network share." A mapped drive letter
  still works, since it names a server you connected yourself.
- Found by a security review of the whole public repo. Ruled out there: a `git.exe` in a repo's folder isn't run in
  place of git, because the Agent SDK sets `NoDefaultCurrentDirectoryInExePath` as it loads (checked by running it).
