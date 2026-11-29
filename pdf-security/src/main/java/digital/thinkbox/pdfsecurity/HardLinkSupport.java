package digital.thinkbox.pdfsecurity;

import java.io.IOException;
import java.nio.file.Files;
import java.nio.file.Path;

/** Checks whether a directory can support publication by hard link. */
public final class HardLinkSupport {
    private HardLinkSupport() {}

    public static void require(Path directory) throws IOException {
        try {
            Path temporary = Files.createTempDirectory(directory, ".pdf-link-probe-");
            Path source = temporary.resolve("source");
            Path link = temporary.resolve("link");
            try {
                Files.createFile(source);
                Files.createLink(link, source);
            } finally {
                Files.deleteIfExists(link);
                Files.deleteIfExists(source);
                Files.delete(temporary);
            }
        } catch (IOException | UnsupportedOperationException error) {
            throw new IOException("Could not verify hard-link support in output folder: " + directory
                + ". Save to a local folder that supports hard links, then copy the finished output to its destination.", error);
        }
    }
}
