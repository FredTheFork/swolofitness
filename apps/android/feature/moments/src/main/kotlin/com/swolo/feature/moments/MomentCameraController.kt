package com.swolo.feature.moments

import android.content.Context
import android.util.Size
import androidx.camera.core.CameraSelector
import androidx.camera.core.ConcurrentCamera
import androidx.camera.core.ImageCapture
import androidx.camera.core.ImageCaptureException
import androidx.camera.core.ImageProxy
import androidx.camera.core.Preview
import androidx.camera.core.UseCaseGroup
import androidx.camera.lifecycle.ProcessCameraProvider
import androidx.camera.view.PreviewView
import androidx.core.content.ContextCompat
import androidx.lifecycle.LifecycleOwner
import java.io.ByteArrayOutputStream
import java.util.concurrent.Executor

/**
 * Moments capture with genuine hardware detection.
 *
 * The controller asks CameraX for the supported concurrent camera combinations
 * and only binds two cameras when a front+rear combination is advertised. If it
 * is not, or if binding throws, capture falls back to sequential: back, unbind,
 * front. A device with a single lens captures the lens it has. No code path
 * assumes a second camera exists.
 */
class MomentCameraController(
    private val context: Context,
    private val lifecycleOwner: LifecycleOwner,
    private val primaryView: PreviewView,
    private val secondaryView: PreviewView,
) {
    private val executor: Executor = ContextCompat.getMainExecutor(context)
    private var provider: ProcessCameraProvider? = null
    private var concurrentCapture: ImageCapture? = null
    private var secondaryCapture: ImageCapture? = null
    private var singleCapture: ImageCapture? = null
    private var concurrentSelectors: Pair<CameraSelector, CameraSelector>? = null
    private var ready = false
    private var started = false

    var supportsConcurrent: Boolean = false
        private set
    private var hasBack = true
    private var hasFront = true

    fun start(onReady: (Boolean) -> Unit) {
        if (started) {
            onReady(ready)
            return
        }
        started = true
        val future = ProcessCameraProvider.getInstance(context)
        future.addListener({
            runCatching {
                provider = future.get()
                setup()
                ready = true
            }.onFailure {
                ready = false
            }
            onReady(ready)
        }, executor)
    }

    private fun setup() {
        val cameraProvider = provider ?: return
        cameraProvider.unbindAll()
        hasBack = cameraProvider.hasCamera(CameraSelector.DEFAULT_BACK_CAMERA)
        hasFront = cameraProvider.hasCamera(CameraSelector.DEFAULT_FRONT_CAMERA)
        concurrentSelectors = findConcurrentSelectors(cameraProvider)
        supportsConcurrent = false
        val selectors = concurrentSelectors
        if (selectors != null) {
            val bound = runCatching {
                val backPreview = Preview.Builder().build().also {
                    it.surfaceProvider = primaryView.surfaceProvider
                }
                val frontPreview = Preview.Builder().build().also {
                    it.surfaceProvider = secondaryView.surfaceProvider
                }
                val backCapture = ImageCapture.Builder()
                    .setCaptureMode(ImageCapture.CAPTURE_MODE_MINIMIZE_LATENCY)
                    .build()
                val frontCapture = ImageCapture.Builder()
                    .setCaptureMode(ImageCapture.CAPTURE_MODE_MINIMIZE_LATENCY)
                    .build()
                cameraProvider.bindToLifecycle(
                    listOf(
                        ConcurrentCamera.SingleCameraConfig(
                            selectors.first,
                            UseCaseGroup.Builder()
                                .addUseCase(backPreview)
                                .addUseCase(backCapture)
                                .build(),
                            lifecycleOwner,
                        ),
                        ConcurrentCamera.SingleCameraConfig(
                            selectors.second,
                            UseCaseGroup.Builder()
                                .addUseCase(frontPreview)
                                .addUseCase(frontCapture)
                                .build(),
                            lifecycleOwner,
                        ),
                    ),
                )
                concurrentCapture = backCapture
                secondaryCapture = frontCapture
            }.isSuccess
            if (bound) {
                supportsConcurrent = true
                return
            }
        }
        bindSingle(
            if (hasBack) CameraSelector.DEFAULT_BACK_CAMERA else CameraSelector.DEFAULT_FRONT_CAMERA,
        )
    }

    private fun findConcurrentSelectors(cameraProvider: ProcessCameraProvider): Pair<CameraSelector, CameraSelector>? {
        for (combination in cameraProvider.availableConcurrentCameraInfos) {
            val back = combination.firstOrNull {
                it.lensFacing == CameraSelector.LENS_FACING_BACK
            } ?: continue
            val front = combination.firstOrNull {
                it.lensFacing == CameraSelector.LENS_FACING_FRONT
            } ?: continue
            return back.cameraSelector to front.cameraSelector
        }
        return null
    }

    private fun bindSingle(selector: CameraSelector, capture: ((ImageCapture) -> Unit)? = null) {
        val cameraProvider = provider ?: return
        runCatching {
            cameraProvider.unbindAll()
            val preview = Preview.Builder().build().also {
                it.surfaceProvider = primaryView.surfaceProvider
            }
            val imageCapture = ImageCapture.Builder()
                .setCaptureMode(ImageCapture.CAPTURE_MODE_MINIMIZE_LATENCY)
                .build()
            cameraProvider.bindToLifecycle(lifecycleOwner, selector, preview, imageCapture)
            singleCapture = imageCapture
            capture?.invoke(imageCapture)
        }.onFailure {
            capture?.invoke(singleCapture ?: return@onFailure)
        }
    }

    fun capture(onCaptured: (CapturedMoment) -> Unit, onError: (String) -> Unit) {
        val timestamp = java.time.Instant.now().toString()
        if (supportsConcurrent) {
            val back = concurrentCapture
            val front = secondaryCapture
            if (back != null && front != null) {
                var rearBytes: ByteArray? = null
                var frontBytes: ByteArray? = null
                var completed = 0
                fun finish() {
                    completed += 1
                    if (completed == 2) {
                        val mode = if (rearBytes != null && frontBytes != null) "dual" else "single"
                        onCaptured(CapturedMoment(frontBytes, rearBytes, mode, timestamp))
                    }
                }
                back.takePicture(executor, object : ImageCapture.OnImageCapturedCallback() {
                    override fun onCaptureSuccess(image: ImageProxy) {
                        rearBytes = image.toJpeg()
                        image.close()
                        finish()
                    }

                    override fun onError(exception: ImageCaptureException) {
                        imageFailure(exception, ::finish)
                    }
                })
                front.takePicture(executor, object : ImageCapture.OnImageCapturedCallback() {
                    override fun onCaptureSuccess(image: ImageProxy) {
                        frontBytes = image.toJpeg()
                        image.close()
                        finish()
                    }

                    override fun onError(exception: ImageCaptureException) {
                        imageFailure(exception, ::finish)
                    }
                })
                return
            }
        }
        captureSequential(timestamp, onCaptured, onError)
    }

    private fun captureSequential(
        timestamp: String,
        onCaptured: (CapturedMoment) -> Unit,
        onError: (String) -> Unit,
    ) {
        if (!hasBack) {
            bindSingle(CameraSelector.DEFAULT_FRONT_CAMERA) { front ->
                front.takePicture(executor, object : ImageCapture.OnImageCapturedCallback() {
                    override fun onCaptureSuccess(image: ImageProxy) {
                        val frontBytes = image.toJpeg()
                        image.close()
                        onCaptured(CapturedMoment(frontBytes, null, "single", timestamp))
                    }

                    override fun onError(exception: ImageCaptureException) {
                        onError("This device could not capture a Moment.")
                    }
                })
            }
            return
        }
        bindSingle(CameraSelector.DEFAULT_BACK_CAMERA) { back ->
            back.takePicture(executor, object : ImageCapture.OnImageCapturedCallback() {
                override fun onCaptureSuccess(image: ImageProxy) {
                    val rear = image.toJpeg()
                    image.close()
                    if (!hasFront) {
                        onCaptured(CapturedMoment(null, rear, "single", timestamp))
                        return
                    }
                    // The single session must rebind before the second lens can
                    // capture; this is the documented fallback interval.
                    primaryView.postDelayed({
                        bindSingle(CameraSelector.DEFAULT_FRONT_CAMERA) { front ->
                            front.takePicture(executor, object : ImageCapture.OnImageCapturedCallback() {
                                override fun onCaptureSuccess(frontImage: ImageProxy) {
                                    val frontBytes = frontImage.toJpeg()
                                    frontImage.close()
                                    onCaptured(
                                        CapturedMoment(
                                            frontBytes,
                                            rear,
                                            if (frontBytes != null) "sequential" else "single",
                                            timestamp,
                                        ),
                                    )
                                }

                                override fun onError(exception: ImageCaptureException) {
                                    onCaptured(CapturedMoment(null, rear, "single", timestamp))
                                }
                            })
                        }
                    }, 500)
                }

                override fun onError(exception: ImageCaptureException) {
                    // No back lens or capture failed: try the front camera alone.
                    bindSingle(CameraSelector.DEFAULT_FRONT_CAMERA) { front ->
                        front.takePicture(executor, object : ImageCapture.OnImageCapturedCallback() {
                            override fun onCaptureSuccess(frontImage: ImageProxy) {
                                val frontBytes = frontImage.toJpeg()
                                frontImage.close()
                                onCaptured(CapturedMoment(frontBytes, null, "single", timestamp))
                            }

                            override fun onError(error: ImageCaptureException) {
                                onError("This device could not capture a Moment. You can still publish a text update in the Feed.")
                            }
                        })
                    }
                }
            })
        }
    }

    private fun imageFailure(exception: ImageCaptureException, finish: () -> Unit) {
        finish()
    }

    fun stop() {
        provider?.unbindAll()
        started = false
        ready = false
        supportsConcurrent = false
        concurrentCapture = null
        secondaryCapture = null
        singleCapture = null
    }

    private fun ImageProxy.toJpeg(): ByteArray? = runCatching {
        val bitmap = toBitmap()
        val output = ByteArrayOutputStream()
        bitmap.compress(android.graphics.Bitmap.CompressFormat.JPEG, 88, output)
        output.toByteArray()
    }.getOrNull()
}
