import org.gradle.api.file.FileSystemOperations
import javax.inject.Inject

plugins {
    id("com.android.application")
    id("org.jetbrains.kotlin.android")
}

android {
    namespace = "io.github.schachtrainer"
    compileSdk = 34

    defaultConfig {
        applicationId = "io.github.schachtrainer"
        minSdk = 24
        targetSdk = 34
        // CI übergibt steigende Nummern, damit neue APKs über alte installiert werden.
        versionCode = (System.getenv("VERSION_CODE") ?: "1").toInt()
        versionName = System.getenv("VERSION_NAME") ?: "1.0.0"
        // Repository, dessen Releases die App auf Updates prüft (in CI: das eigene Repo).
        val updateRepo = System.getenv("GITHUB_REPOSITORY") ?: "dasistmeintemp-afk/chess-training"
        buildConfigField("String", "UPDATE_REPO", "\"$updateRepo\"")
    }

    buildFeatures {
        buildConfig = true
    }

    signingConfigs {
        // Privater Schlüssel aus den CI-Secrets, wenn vorhanden (SIGNING_KEYSTORE ...);
        // sonst der feste Schlüssel im Repo. So hat jede Build dieselbe Signatur und
        // Updates lassen sich ohne Deinstallieren (und ohne Datenverlust) installieren.
        create("shared") {
            val privateKey = System.getenv("SIGNING_KEYSTORE")
            storeFile = if (privateKey.isNullOrEmpty()) rootProject.file("schachtrainer.keystore") else file(privateKey)
            storePassword = System.getenv("SIGNING_PASSWORD") ?: "schachtrainer"
            keyAlias = System.getenv("SIGNING_ALIAS") ?: "schachtrainer"
            keyPassword = System.getenv("SIGNING_PASSWORD") ?: "schachtrainer"
        }
    }

    buildTypes {
        debug {
            signingConfig = signingConfigs.getByName("shared")
        }
        release {
            signingConfig = signingConfigs.getByName("shared")
            isMinifyEnabled = false
        }
    }

    compileOptions {
        sourceCompatibility = JavaVersion.VERSION_17
        targetCompatibility = JavaVersion.VERSION_17
    }
    kotlinOptions {
        jvmTarget = "17"
    }

    androidResources {
        // Standardmäßig werden Dateien wie "_foo" oder ".xyz" ausgelassen; die Web-App
        // braucht alles, was kopiert wird. .wasm nicht komprimieren (schneller laden).
        ignoreAssetsPattern = "!.svn:!.git:!.ds_store:!*.scc:!CVS:!thumbs.db:!picasa.ini:!*~"
        noCompress += "wasm"
    }

    lint {
        checkReleaseBuilds = false
    }
}

dependencies {
    implementation("androidx.webkit:webkit:1.12.1")
}

/**
 * Kopiert die Web-App (eine Ebene über android/) beim Build in ein generiertes
 * Asset-Verzeichnis. So liegt sie nur einmal im Repo und die APK ist trotzdem
 * vollständig offline.
 */
abstract class CopyWebApp : DefaultTask() {
    @get:Internal
    abstract val webRoot: DirectoryProperty

    @get:Input
    abstract val includes: ListProperty<String>

    @get:InputFiles
    @get:PathSensitive(PathSensitivity.RELATIVE)
    val webFiles: FileTree
        get() {
            val patterns = includes.get()
            return webRoot.asFileTree.matching { include(patterns) }
        }

    @get:OutputDirectory
    abstract val outputDir: DirectoryProperty

    @get:Inject
    abstract val fs: FileSystemOperations

    @TaskAction
    fun copy() {
        val root = webRoot.get().asFile
        val patterns = includes.get()
        fs.sync {
            from(root) { include(patterns) }
            into(outputDir)
        }
        check(outputDir.get().file("index.html").asFile.isFile) { "index.html fehlt in $root" }
        check(outputDir.get().file("engine/stockfish.wasm").asFile.isFile) { "engine/stockfish.wasm fehlt in $root" }
    }
}

val copyWebApp = tasks.register<CopyWebApp>("copyWebApp") {
    webRoot.set(rootProject.layout.projectDirectory.dir(".."))
    includes.set(
        listOf(
            "index.html",
            "manifest.webmanifest",
            // sw.js bewusst nicht: in der APK liegt alles lokal, ein Service-Worker-Cache
            // würde nach einem App-Update nur alte Dateien ausliefern (siehe MainActivity).
            "css/**",
            "js/**",
            "engine/**",
            "icons/**",
            "data/puzzles.json",
        )
    )
}

androidComponents {
    onVariants { variant ->
        variant.sources.assets?.addGeneratedSourceDirectory(copyWebApp, CopyWebApp::outputDir)
    }
}
